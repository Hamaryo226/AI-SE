// Run only the pinned previous installer, in a new disposable directory.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import {controlBytes,digest,read} from '../src/policy.mjs'
import {unpack} from '../office/package.mjs'
import {base,release,doctor,deploy,fleet} from '../src/distribution.mjs'
import {combinations} from './deploy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'

const archive='f0ab290cc4755d9d618b3af1ef8033c0650d3285f0f93985f691e418292d18f0'
function save(path,data){
  fs.mkdirSync(dirname(path),{recursive:true,mode:0o700})
  fs.writeFileSync(path,data,{flag:'wx',mode:0o600})
}
function snapshot(dir,payloadOnly=false){
  const hashes={}
  for(const name of fs.readdirSync(dir,{recursive:true})){
    const key=name.split(sep).join('/')
    if(payloadOnly&&key.startsWith('.ai-se/state/'))continue
    const path=join(dir,name),st=fs.lstatSync(path)
    if(st.isDirectory())continue
    assert.ok(st.isFile())
    hashes[key]=[digest(fs.readFileSync(path)),st.mode&0o777]
  }
  return hashes
}
async function run(path,root){
  const bytes=controlBytes(path,64*1024*1024)
  assert.ok(bytes&&digest(bytes)===archive,'指定された旧版ZIPと一致しません')
  const old=join(root,'旧版')
  for(const [key,data] of unpack(bytes)){
    if(/^(roles|skills)\/|^tools\/sources\.json$|^src\/(distribution|policy|hook)\.mjs$/.test(key))
      save(join(old,key),data)
  }
  const prev=await import(pathToFileURL(join(old,'src/distribution.mjs')))
  assert.equal(prev.release,'0.15.0')
  const approved=read(join(base,'test/bundles.json'))
  const contexts=combinations.map(products=>{
    const dir=join(root,products.join(' '))
    save(join(dir,'.codex/hooks.json'),'{ "custom": 12345678901234567899 }\r\n')
    save(join(dir,'.claude/settings.json'),'{"theme":"dark"}')
    save(join(dir,'既存の原稿.txt'),'保持')
    const original=snapshot(dir)
    prev.deploy('install',dir,products,true)
    assert.equal(doctor(dir).version,prev.release)
    const installed=snapshot(dir,true)
    deploy('update',dir,undefined,true)
    const state=doctor(dir)
    assert.ok(state.filesMatch&&!state.deploymentLocked&&state.version===release)
    for(const [product,prefix] of Object.entries({codex:'.agents',claude:'.claude',copilot:'.github'})){
      const directory=join(dir,prefix,'skills')
      if(!products.includes(product)||product==='copilot'&&products.length>1){
        assert.ok(!fs.existsSync(directory))
        continue
      }
      assert.deepEqual(fs.readdirSync(directory).sort(),Object.keys(approved).sort())
      for(const [name,hash] of Object.entries(approved)){
        const result=inspectSkill(join(directory,name))
        assert.ok(result.staticChecksPassed&&result.bundleHash===hash,name)
      }
    }
    assert.deepEqual(deploy('update',dir,undefined,true).changes,[])
    return {dir,products,original,installed}
  })
  const targets=contexts.map(({dir,products})=>({dir,products}))
  const spec={version:release,operation:'update',targets}
  const lock=join(targets.at(-1).dir,'.ai-se/deploy.lock')
  save(lock,'fixture')
  const snapshotAll=()=>targets.map(t=>snapshot(t.dir))
  const locked=snapshotAll()
  assert.ok(doctor(targets.at(-1).dir).deploymentLocked)
  assert.throws(()=>fleet(spec,true),/lock|ロック/)
  assert.deepEqual(snapshotAll(),locked)
  fs.unlinkSync(lock) // only the fixture created here
  for(const {dir,original,installed} of contexts){
    deploy('rollback',dir,undefined,true)
    assert.equal(doctor(dir).version,prev.release)
    assert.ok(doctor(dir).filesMatch)
    assert.deepEqual(snapshot(dir,true),installed)
    deploy('uninstall',dir,undefined,true)
    assert.deepEqual(snapshot(dir),original)
  }
  return {release,previous:prev.release,archive,combinations,reviewedSkills:Object.keys(approved).length,
    updateAndRollback:true,lockedFleetChanges:0,originalFilesRestored:true,productExecution:false}
}
if(import.meta.main){
  if(process.argv.length!==3)throw Error('node tools/upgrade.mjs AI-SE-0.15.0-preview.zip')
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'旧版 復帰-'))
  try{console.log(JSON.stringify(await run(process.argv[2],fs.realpathSync(temp.path)),null,2))}
  finally{temp.remove()}
}

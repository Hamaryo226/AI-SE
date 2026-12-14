import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {base,deploy,release} from '../src/distribution.mjs'
import {lockFix} from '../audit/lock-fix.mjs'
import {file,sha,proof} from '../audit/package.mjs'
import {root,finalSet,data} from '../candidate/portfolio.mjs'
import {dir as repaired,name,inputs,bundle} from './common.mjs'

const save=(p,bytes)=>{
  fs.mkdirSync(dirname(p),{recursive:true,mode:0o700})
  fs.writeFileSync(p,bytes,{flag:'wx',mode:0o600})
}
function snapshot(dir){
  return fs.readdirSync(dir,{recursive:true}).sort().flatMap(path=>{
    const p=join(dir,path),stat=fs.lstatSync(p)
    return stat.isDirectory()?[]:[[path,sha(file(p)),stat.mode]]
  })
}
// A lock error alone cannot prove atomicity. Read every destination again.
export function blockedAttempt(attempt,read){
  const before=read()
  assert.equal(before.length,7)
  assert.throws(attempt,/lock|ロック/)
  const after=read()
  assert.deepEqual(after,before)
  return {checked:after.length,changed:0}
}
// The staged release exists only for this test. No caller-controlled target.
export async function rehearse(){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'更新確認 版-'))
  try{
    const home=fs.realpathSync(temp.path),stage=join(home,'隔離')
    const inventory=file(join(base,'evidence/local.json'))
    assert.equal(sha(inventory),proof)
    const {sha256}=JSON.parse(inventory)
    const changes=lockFix(base,stage)
    const source=join(stage,'src/distribution.mjs')
    const marker="export const release='0.15.0'"
    const before=file(source).toString()
    assert.equal(before.split(marker).length,2)
    fs.writeFileSync(source,before.replace(marker,"export const release='0.16.3'"))
    const frozen=data('evidence/final.json').map(f=>f.name==='ai-se-incident'?data('evidence/corrected.json'):f)
    assert.deepEqual(finalSet().map(({text,...f})=>f),frozen)
    const list=JSON.parse(file(join(base,'tools/sources.json')))
    const candidates=[]
    const verified=inputs()
    for(const key of list){
      if(!/^(roles\/|skills\/|tools\/sources\.json$|src\/(hook|policy)\.mjs$)/.test(key))continue
      const bytes=file(join(base,key))
      assert.equal(sha(bytes),sha256[key])
      const skill=key.startsWith('skills/')
      const replacement=key.startsWith('skills/'+name+'/')
      const copy=replacement?file(join(repaired,key.slice(8+name.length))):
        skill?file(join(root,'bundles',key.slice(7))):bytes
      if(replacement)assert.equal(sha(copy),verified.files[key.slice(8+name.length)])
      if(skill)candidates.push([key.slice(7),copy,bytes])
      save(join(stage,key),copy)
    }
    assert.equal(candidates.length,22)
    assert.equal(candidates.filter(([key])=>key.startsWith(name+'/')).length,Object.keys(verified.files).length)
    const next=await import(pathToFileURL(source))
    assert.equal(next.release,'0.16.3')
    assert.equal(release,'0.15.0')
    const map={codex:'.agents',claude:'.claude',copilot:'.github'}
    const projects=[]
    for(const combo of [['codex'],['claude'],['copilot'],['codex','claude'],['codex','copilot'],['claude','copilot'],next.products]){
      const dir=join(home,'架空 '+combo.join(' '))
      save(join(dir,'.codex/hooks.json'),'{ "custom": 12345678901234567899 }\r\n')
      save(join(dir,'.claude/settings.json'),'{"theme":"dark"}')
      save(join(dir,'原稿.txt'),'保持する')
      const initial=snapshot(dir)
      const check=(version,n)=>{
        const r=next.doctor(dir)
        assert.equal(r.version,version)
        assert.ok(r.filesMatch&&!r.deploymentLocked)
        for(const [id,prefix] of Object.entries(map)){
          const wanted=combo.includes(id)&&(id!=='copilot'||combo.length===1)
          for(const row of candidates){
            const p=join(dir,prefix,'skills',row[0])
            if(wanted)assert.ok(file(p).equals(row[n]))
            else assert.ok(!fs.existsSync(p))
          }
        }
      }
      deploy('install',dir,combo,true)
      check(release,2)
      // The rollback ledger deliberately changes so the update can be restored.
      const deployed=()=>snapshot(dir).filter(([path])=>!path.replaceAll('\\','/').startsWith('.ai-se/state/'))
      const oldFiles=deployed()
      next.deploy('update',dir,undefined,true)
      check(next.release,1)
      assert.deepEqual(next.deploy('update',dir,undefined,true).changes,[])
      const lock=join(dir,'.ai-se/deploy.lock')
      save(lock,'fixture')
      const locked=snapshot(dir)
      assert.ok(next.doctor(dir).deploymentLocked)
      assert.throws(()=>next.deploy('update',dir,undefined,true),/lock|ロック/)
      assert.deepEqual(locked,snapshot(dir))
      fs.unlinkSync(lock)
      next.deploy('rollback',dir,undefined,true)
      check(release,2)
      assert.deepEqual(deployed(),oldFiles)
      next.deploy('uninstall',dir,undefined,true)
      assert.deepEqual(snapshot(dir),initial)
      projects.push(combo)
    }
    const targets=projects.map(products=>{
      const dir=join(home,'一括 '+products.join(' '))
      fs.mkdirSync(dir)
      const plan=next.direct(dir,products)
      next.direct(dir,products,{apply:true,expected:plan})
      for(const [id,prefix] of Object.entries(map)){
        const wanted=products.includes(id)&&(id!=='copilot'||products.length===1)
        for(const [key,bytes] of candidates){
          const p=join(dir,prefix,'skills',key)
          if(wanted)assert.ok(file(p).equals(bytes))
          else assert.ok(!fs.existsSync(p))
        }
      }
      const p=join(dir,plan.files.find(f=>f.path.endsWith('/'+name+'/SKILL.md')).path)
      const original=file(p)
      fs.appendFileSync(p,'\n変更あり')
      const modified=snapshot(dir)
      assert.throws(()=>next.direct(dir,products,{apply:true,remove:true,expected:plan}),/異なります/)
      assert.deepEqual(snapshot(dir),modified)
      fs.writeFileSync(p,original)
      next.direct(dir,products,{apply:true,remove:true,expected:plan})
      assert.deepEqual(snapshot(dir),[])
      return {dir,products}
    })
    const fleet=operation=>next.fleet({version:next.release,operation,targets},true)
    const lock=join(targets.at(-1).dir,'.ai-se/deploy.lock')
    save(lock,'fixture')
    const lockedFleet=blockedAttempt(()=>fleet('install'),()=>targets.map(t=>snapshot(t.dir)))
    fs.unlinkSync(lock)
    fleet('install')
    for(const {dir,products} of targets){
      assert.ok(next.doctor(dir).filesMatch)
      for(const [id,prefix] of Object.entries(map)){
        const wanted=products.includes(id)&&(id!=='copilot'||products.length===1)
        for(const [key,bytes] of candidates){
          const p=join(dir,prefix,'skills',key)
          if(wanted)assert.ok(file(p).equals(bytes))
          else assert.ok(!fs.existsSync(p))
        }
      }
    }
    fleet('uninstall')
    for(const {dir} of targets)assert.deepEqual(snapshot(dir),[])
    return {projects,restored:projects.length,lockConflictsBlocked:projects.length,bundle,direct:projects.length,changedFilesProtected:projects.length,lockedFleet,fleet:targets.length,
      files:candidates.length,distribution:sha(file(source)),lockFix:changes,adopted:false,fieldVerified:false}
  }finally{temp.remove()}
}
if(import.meta.main)console.log(JSON.stringify(await rehearse(),null,2))

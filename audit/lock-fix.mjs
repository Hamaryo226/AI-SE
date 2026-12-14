// A08 review copy only. Never edit the release, a user's project or an existing lock.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {file,proof,sha} from './package.mjs'

const originals={
  'src/distribution.mjs':'584068a82a4516c7bc04b9231b3cad69a1120f81effc48c5ef25411a26a96b0d',
  'ai-se.mjs':'6403095d99222f1c9a4725f90b2daf2bca9e2102141d0e82332f5d931ddd3d80'
}

function pinned(root,key,hash){
  const path=join(root,key)
  assert.equal(fs.realpathSync(path),path)
  const data=file(path)
  assert.equal(sha(data),hash,'対象版不一致 '+key)
  return data
}

function once(text,from,to){
  const parts=text.split(from)
  assert.equal(parts.length,2)
  return parts.join(to)
}

function proposal(key,text){
  if(key==='ai-se.mjs')return once(text,
    '    if(args.includes(\'--codex\')) {',
    `    if(result.deploymentLocked) {
      if(!process.exitCode)process.exitCode=2
      return result
    }
    if(args.includes('--codex')) {`)
  // A no-op must acquire all locks and recheck the read set as well.
  text=once(text,'  if(!plans.some(p=>Object.keys(p.after).length))return\n','')
  return once(text,'  return {installed:!!current,',
    `  const deploymentLocked=!!fs.lstatSync(join(pathAt(root,'.ai-se'),'deploy.lock'),{throwIfNoEntry:false})
  if(deploymentLocked)warnings.push('配布ロックがあります。管理者が処理状況と控えを確認するまで再適用を保留し、ロックを削除しないでください')
  return {deploymentLocked,installed:!!current,`)
}

const save=(path,data)=>fs.writeFileSync(path,data,{flag:'wx',mode:0o600})
export function lockFix(root,output){
  root=fs.realpathSync(root)
  output=resolve(output)
  const parent=fs.realpathSync(dirname(output))
  const distance=relative(root,parent)
  assert.ok(isAbsolute(distance)||distance==='..'||distance.startsWith('..'+sep),'対象の外に新規出力先を指定してください')
  const changes=Object.entries(originals).map(([key,hash])=>{
    const source=pinned(root,key,hash)
    return [key,proposal(key,source.toString('utf8'))]
  })
  fs.mkdirSync(output,{mode:0o700})
  fs.mkdirSync(join(output,'src'),{mode:0o700})
  const hashes={}
  for(const [key,text] of changes){
    const path=join(output,key)
    save(path,text)
    assert.equal(sha(file(path)),sha(text))
    hashes[key]={before:originals[key],candidate:sha(text)}
  }
  return {target:'0.15.0',hashes,adopted:false}
}

function stage(root,source){
  const {release,sha256}=JSON.parse(pinned(root,'evidence/local.json',proof))
  assert.equal(release,'0.15.0')
  const patch=lockFix(root,source)
  for(const [key,hash] of Object.entries(sha256)){
    if(Object.hasOwn(originals,key)){
      assert.equal(hash,originals[key])
      continue
    }
    const data=pinned(root,key,hash)
    fs.mkdirSync(dirname(join(source,key)),{recursive:true,mode:0o700})
    save(join(source,key),data)
  }
  return patch
}

const lock='.ai-se/deploy.lock'
function snapshot(dir){
  return fs.readdirSync(dir,{recursive:true}).sort().flatMap(key=>{
    const path=join(dir,key)
    const info=fs.lstatSync(path)
    return info.isDirectory()?[]:[[key,sha(file(path)),info.mode]]
  })
}

export function exercise(root){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'ロック 監査-'))
  try{
    const home=fs.realpathSync(temp.path)
    const source=join(home,'検証候補')
    const patch=stage(fs.realpathSync(root),source)
    const run=(args,status=0)=>{
      const result=spawnSync(process.execPath,args,{cwd:source,encoding:'utf8',timeout:90000,
        env:{HOME:home,USERPROFILE:home,TMPDIR:home,TEMP:home,TMP:home,PATH:args.includes('--codex')?home:process.env.PATH,
          SystemRoot:process.env.SystemRoot}})
      assert.equal(result.status,status,'候補の実行結果不一致 '+args[0]+' '+args[1])
      return result.stdout
    }
    const local=(...args)=>JSON.parse(run(['ai-se.mjs',...args]))
    const check=(dir,status,...args)=>JSON.parse(run(['ai-se.mjs','doctor',dir,...args],status))
    const dirs=['単独','後続','直接'].map(k=>join(home,k))
    for(const path of dirs)fs.mkdirSync(path)
    const [one,two,raw]=dirs
    const fleet=join(home,'一括.json')
    save(fleet,JSON.stringify({version:'0.15.0',operation:'install',targets:[one,two].map(dir=>({dir,products:['codex']}))}))
    local('fleet',fleet,'--apply')
    assert.equal(check(two,0).deploymentLocked,false)
    const direct=(...args)=>['tools/deploy.mjs',...args]
    const plan=join(home,'初回.json'),again=join(home,'再導入.json')
    const initial=JSON.parse(run(direct('plan',raw,'codex',plan)))
    run(direct('apply',raw,plan,initial.sha256,'--apply'))
    const repeat=JSON.parse(run(direct('plan',raw,'codex',again)))
    assert.ok(repeat.files.every(f=>!f.added))
    const marker='LOCK_CONTENT_PRIVATE'
    for(const dir of [two,raw])save(join(dir,lock),marker)
    const before=dirs.map(snapshot)
    const report=check(two,2)
    assert.equal(report.filesMatch,true)
    assert.equal(report.deploymentLocked,true)
    assert.deepEqual(report.changed,[])
    assert.ok(report.warnings.some(w=>w.includes('配布ロック')))
    assert.ok(!JSON.stringify(report).includes(marker))
    assert.deepEqual(check(two,2,'--codex'),report)
    assert.equal(check(raw,1).deploymentLocked,true)
    const operations=[
      ['ai-se.mjs','install',two,'--products=codex','--apply'],
      ['ai-se.mjs','update',two,'--apply'],
      ['ai-se.mjs','uninstall',two,'--apply'],
      ['ai-se.mjs','fleet',fleet,'--apply'],
      direct('apply',raw,again,repeat.sha256,'--apply'),
      direct('remove',raw,plan,initial.sha256,'--apply')
    ]
    for(const args of operations){
      assert.equal(run(args,1),'')
      assert.deepEqual(dirs.map(snapshot),before)
    }
    const sample=join(two,'.codex/hooks.json')
    fs.appendFileSync(sample,' ')
    const drift=check(two,1)
    assert.equal(drift.deploymentLocked,true)
    assert.equal(drift.filesMatch,false)
    assert.deepEqual(drift.changed,['.codex/hooks.json'])
    assert.equal(file(join(two,lock)).toString(),marker)
    const suite=['core','distribution','deploy','deploy-audit'].map(k=>'test/'+k+'.test.mjs')
    const tap=run(['--test','--test-reporter=tap',...suite])
    for(const metric of ['tests 44','pass 44','fail 0','skipped 0','todo 0','cancelled 0'])
      assert.ok(tap.split(/\r?\n/).includes('# '+metric))
    return {...patch,scope:'isolated-candidate',blocked:operations.length,noOpBlocked:['install','update','fleet','direct'],
      lockOnlyExit:2,changedExit:1,existingRegression:44,fieldVerified:false}
  }finally{temp.remove()}
}

if(import.meta.main){
  const [action,target,output,...extra]=process.argv.slice(2)
  let result
  if(action==='check'&&output===undefined)result=exercise(target??process.env.AI_SE_TARGET??process.cwd())
  else if(action==='write'&&target&&output&&!extra.length)result=lockFix(target,output)
  else throw Error('node audit/lock-fix.mjs check [ROOT] | write ROOT NEW')
  console.log(JSON.stringify(result,null,2))
}

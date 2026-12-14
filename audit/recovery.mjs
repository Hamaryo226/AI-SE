// R09 / A08. Only execute a private, byte-pinned copy of the preview CLIs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {dirname,isAbsolute,join,resolve,sep} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'

const release='0.15.0',prior='0.14.0'
const indexHash='4cbf9f8f2781367b80f67de7c277056b209c18f19ab2a6ceb97fd6aca66558d8'
// Sorted [relative path, SHA-256] pairs, captured from the actual v0.14.0 installer.
const oldTree='bbf4c2714d6eb87a349ec5d6f8105ad0a7289d256c69d9739867439537fa0bf7'
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const json=x=>JSON.stringify(x,null,2)+'\n'
const save=(file,body)=>{
  fs.mkdirSync(dirname(file),{recursive:true,mode:0o700})
  fs.writeFileSync(file,body,{flag:'wx',mode:0o600})
}
const load=path=>JSON.parse(fs.readFileSync(path,'utf8'))
const hooks=['.codex/hooks.json','.claude/settings.json','.github/hooks/ai-se.json']
const ledger='.ai-se/state/release.json'
const previous='.ai-se/state/previous.json'
const lock='.ai-se/deploy.lock'

function pinned(root,name,hash){
  let path=root
  for(const segment of name.split('/')){
    assert.match(segment,/^(?!\.\.?$)[a-zA-Z0-9_.-]+$/)
    path=join(path,segment)
    assert.ok(!fs.lstatSync(path).isSymbolicLink())
  }
  const stat=fs.lstatSync(path)
  assert.ok(stat.isFile()&&stat.nlink===1&&stat.size>0&&stat.size<=16*1024*1024)
  const bytes=fs.readFileSync(path)
  assert.equal(digest(bytes),hash,'監査対象の版不一致 '+name)
  return bytes
}
function stage(root,target){
  const {release:version,sha256}=JSON.parse(pinned(root,'evidence/local.json',indexHash))
  assert.equal(version,release)
  const wanted=/^(?:src\/|skills\/|roles\/|ai-se\.mjs$|tools\/(?:sources\.json|(?:deploy|upgrade|archives)\.mjs)$|office\/(?:documents|package|relationships|png)\.mjs$|evidence\/runtime-v15\/upgrade\.json$)/
  for(const [name,hash] of Object.entries(sha256))if(wanted.test(name))
    save(join(target,name),pinned(root,name,hash))
}
// Exclude directories, not hidden files. The installer intentionally leaves empty directories.
function snapshot(root){
  const names=fs.readdirSync(root,{recursive:true}).sort()
  return names.flatMap(path=>{
    const file=join(root,path)
    const st=fs.lstatSync(file)
    if(st.isDirectory())return []
    assert.ok(st.isFile()&&st.nlink===1)
    return [[path.split(sep).join('/'),digest(fs.readFileSync(file)),st.mode&0o777]]
  }).sort(([a],[b])=>a<b?-1:a>b?1:0)
}
function runner(temp,source){
  const env={HOME:temp,USERPROFILE:temp,TEMP:temp,TMP:temp,TMPDIR:temp,SystemRoot:process.env.SystemRoot}
  return (tool,args,ok=true)=>{
    const result=spawnSync(process.execPath,[join(source,tool),...args],{
      env,cwd:temp,encoding:'utf8',timeout:45000,maxBuffer:4*1024*1024})
    if(result.error)throw result.error
    assert.equal(result.status,ok?0:1,tool+' '+args[0]+' 終了値不一致')
    if(!ok){
      assert.equal(result.stdout,'')
      assert.ok(result.stderr.trim())
      return result.stderr
    }
    return JSON.parse(result.stdout)
  }
}
function seed(dir){
  for(const [i,key] of hooks.entries()){
    const path=join(dir,key)
    save(path,'{ "owner": "監査-'+(i+1)+'", "custom": [1.0, 1e-4], "hooks": {} }\r\n')
    if(process.platform!=='win32')fs.chmodSync(path,[0o600,0o640,0o644][i])
  }
}
// Rebuild the old installed state without loading any backdated or reconstructed code.
// Only number normalization and ledger metadata differ for this exact configuration.
function priorFixture(dir){
  const file=join(dir,ledger)
  const record=load(file)
  assert.equal(record.version,release)
  record.version=prior
  for(const name of hooks){
    const path=join(dir,name)
    const text=json(load(path))
    fs.writeFileSync(path,text)
    record.files[name]=digest(text)
  }
  record.recoveryHash=digest(JSON.stringify([prior,record.products,record.files,record.original,null]))
  fs.writeFileSync(file,json(record))
  const tree=snapshot(dir)
  assert.equal(tree.length,123)
  assert.equal(digest(JSON.stringify(tree.map(([name,sha])=>[name,sha]))),oldTree)
  return tree
}
function installed(dir){
  return snapshot(dir).filter(([name])=>!name.startsWith('.ai-se/state/'))
}
function managed(run,temp){
  const dir=join(temp,'一括対象外 案件')
  seed(dir)
  const start=snapshot(dir)
  const cli=(op,args=[],ok=true)=>run('ai-se.mjs',[op,dir,...args],ok)
  const apply=(op,ok=true)=>cli(op,['--apply'],ok)
  const check=version=>{
    const state=cli('doctor')
    assert.equal(state.version,version)
    assert.equal(state.filesMatch,true)
    assert.deepEqual(state.products,['codex','claude','copilot'])
  }
  const first=cli('install')
  assert.deepEqual(snapshot(dir),start)
  assert.deepEqual(apply('install').changes,first.changes)
  const current=installed(dir)
  assert.deepEqual(apply('install').changes,[])
  const before=priorFixture(dir)
  check(prior)
  const old=installed(dir)
  const preview=cli('update')
  assert.deepEqual(snapshot(dir),before)
  assert.deepEqual(apply('update').changes,preview.changes)
  check(release)
  assert.deepEqual(installed(dir),current)
  for(const key of hooks)assert.match(fs.readFileSync(join(dir,key),'utf8'),/1\.0,\s*1e-4/)
  const updated=snapshot(dir)
  // A byte changed in the previous ledger must prevent even an apparently safe rollback.
  const backup=join(dir,previous),value=fs.readFileSync(backup)
  fs.appendFileSync(backup,' ')
  const damaged=snapshot(dir)
  assert.match(apply('rollback',false),/バックアップ/)
  assert.deepEqual(snapshot(dir),damaged)
  fs.writeFileSync(backup,value)
  apply('rollback')
  check(prior)
  assert.deepEqual(installed(dir),old)
  apply('rollback')
  check(release)
  assert.deepEqual(snapshot(dir),updated)
  // The test owns this fabricated lock. Never clear a real operator's lock.
  save(join(dir,lock),'fixture-only')
  const locked=snapshot(dir)
  const doctor=cli('doctor')
  const noop=apply('install')
  const conflict=apply('uninstall',false)
  assert.match(conflict,/EEXIST/)
  assert.deepEqual(snapshot(dir),locked)
  assert.equal(doctor.filesMatch,true)
  assert.deepEqual(noop.changes,[])
  fs.renameSync(join(dir,lock),join(temp,'監査用ロックの控え'))
  apply('uninstall')
  assert.deepEqual(snapshot(dir),start)
  return {fixture:prior,oldTree,oldFiles:before.length,updatedSettings:hooks.length,
    corruptedBackupHeld:true,rollbackRestored:true,resumed:true,originalRestored:true,
    lock:{doctorFilesMatch:doctor.filesMatch,noOpSucceeded:true,writeBlocked:true,operatorCheckRequired:true}}
}
function direct(run,temp,source){
  const dir=join(temp,'直接 配置'),plan=join(temp,'初回.json')
  const existing='.agents/skills/ai-se-impact/SKILL.md'
  save(join(dir,existing),fs.readFileSync(join(source,'skills/ai-se-impact/SKILL.md')))
  const before=snapshot(dir)
  const cmd=(args,ok=true)=>run('tools/deploy.mjs',args,ok)
  const p=cmd(['plan',dir,'codex',plan])
  assert.equal(p.sha256,digest(fs.readFileSync(plan)))
  assert.deepEqual(p.files.filter(f=>!f.added).map(f=>f.path),[existing])
  const invoke=(op,ok=true)=>cmd([op,dir,plan,p.sha256,'--apply'],ok)
  const preview=cmd(['apply',dir,plan,p.sha256])
  assert.deepEqual(snapshot(dir),before)
  assert.deepEqual(invoke('apply').changes,preview.changes)
  const file=join(dir,'.ai-se/runtime/hook.mjs'),clean=fs.readFileSync(file)
  fs.appendFileSync(file,'\n// 一時的な追記\n')
  const edited=snapshot(dir)
  assert.match(invoke('remove',false),/配置先の内容/)
  assert.deepEqual(snapshot(dir),edited)
  fs.writeFileSync(file,clean)
  invoke('remove')
  assert.deepEqual(snapshot(dir),before)
  return {added:preview.changes.length,previousFiles:before.length,editHeld:true,originalRestored:true}
}
function group(run,temp){
  const dirs=['一括 先行','一括 後続'].map(n=>join(temp,n))
  for(const dir of dirs)seed(dir)
  const before=dirs.map(snapshot),spec=join(temp,'案件一覧.json')
  const plan={version:release,operation:'install',targets:dirs.map(dir=>({dir}))}
  save(spec,json(plan))
  const apply=(ok=true)=>run('ai-se.mjs',['fleet',spec,'--apply'],ok)
  const preview=run('ai-se.mjs',['fleet',spec])
  assert.deepEqual(dirs.map(snapshot),before)
  save(join(dirs[1],lock),'fixture-only')
  const busy=dirs.map(snapshot)
  assert.match(apply(false),/EEXIST/)
  assert.deepEqual(dirs.map(snapshot),busy)
  fs.renameSync(join(dirs[1],lock),join(temp,'後続ロックの控え'))
  const done=apply()
  assert.deepEqual(done.map(r=>r.changes),preview.map(r=>r.changes))
  assert.deepEqual(apply().map(r=>r.changes),[[],[]])
  fs.writeFileSync(spec,json({...plan,operation:'uninstall'}))
  apply()
  assert.deepEqual(dirs.map(snapshot),before)
  return {targets:dirs.length,secondLockHeld:true,firstUnchanged:true,resumed:true,originalRestored:true}
}
export async function recovery(root,archives){
  assert.ok(isAbsolute(root))
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'復旧 監査-'))
  try{
    const folder=fs.realpathSync(temp.path),source=join(folder,'確認済み配布元')
    stage(fs.realpathSync(root),source)
    const run=runner(folder,source)
    let priorZips=null
    if(archives!==undefined){
      assert.ok(isAbsolute(archives))
      const legacy=load(join(source,'evidence/runtime-v15/upgrade.json'))
      const copies=join(folder,'照合済み旧版')
      for(const [version,sha] of Object.entries(legacy.archives)){
        const name='AI-SE-'+version+'-preview.zip'
        save(join(copies,name),pinned(archives,name,sha))
      }
      const actual=run('tools/upgrade.mjs',[copies])
      assert.deepEqual(actual.archives,legacy.archives)
      assert.deepEqual(actual.tests,legacy.tests)
      priorZips={verified:Object.keys(actual.archives).length,configurations:actual.tests.length}
    }
    return {release,indexHash,scope:'local-files-only',platform:process.platform,priorZips,
      managed:managed(run,folder),direct:direct(run,folder,source),fleet:group(run,folder),
      fieldVerified:false,humanAcceptance:'pending'}
  }finally{temp.remove()}
}
if(import.meta.main){
  const [target=process.env.AI_SE_TARGET??process.cwd(),archives,...extra]=process.argv.slice(2)
  assert.equal(extra.length,0)
  console.log(json(await recovery(resolve(target),archives===undefined?undefined:resolve(archives))).trimEnd())
}

// Run only the pinned previous installer, in a new disposable directory.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,sep} from 'node:path'
import {mock} from 'node:test'
import {pathToFileURL} from 'node:url'
import {controlBytes,digest,read} from '../src/policy.mjs'
import {unpack} from '../office/package.mjs'
import {base,release,doctor,deploy,fleet} from '../src/distribution.mjs'
import {combinations} from './deploy.mjs'
import {bundleHash,inspectSkill,skillFiles} from '../src/skill-review.mjs'

const archives=new Map([
  ['f0ab290cc4755d9d618b3af1ef8033c0650d3285f0f93985f691e418292d18f0','0.15.0'],
  ['e8e010dbe22513697baa189ea6edf9f697fcb1f6fa11e15e11e1ed9bb55b534f','0.16.5'],
  ['b500e13741d8064903879994f391992d27924ad1fa4e333533645374ef59adea','0.16.9'],
  ['244682499f655e3023cd72d4cc4293a16e530c110040f5c3e06d8ddac5d14131','0.16.11'],
  ['741b7064b351e67a3fb23ed68d300bc6b5b7dcb67d69e523c6d6c4eb0e502c1e','0.16.14'],
  ['804fad74ef6509cf436e3a6375ff5fee7ecefead1e0acbfe801e437b2eb38bcd','0.16.15'],
  ['f46bc4f2a4f4f5d5cbd1267042d1d5b62dfa6d459530121b726b8f723f6733e4','0.16.17'],
  ['5c77c2f17c77cad750f75f03ba667581105e169eeac5feb8c4952a41d65dde33','0.16.19'],
  ['af45f4812e59fcbef6b0a916df4d7fc37763788824197697350fd1ad226c7fdf','0.16.25'],
  ['5bec10c6abde5985c136dbc9d90cdc49756ed2ddafa91ac7e668e7b87673ea5f','0.16.29']
])
export const archiveVersion=sha256=>archives.get(sha256)
export const archiveVersions=Object.freeze([...archives.values()])
const sameFactory=new Set(['0.16.29'])
const sameMigration=new Set(['0.16.25',...sameFactory])
const sameImpact=new Set(['0.16.19',...sameMigration])
const samePolicy=new Set(['0.16.17',...sameImpact])
const factory='skills/ai-se-skill-factory'
const migrationFile='skills/ai-se-migration/SKILL.md'
const impactFiles=['skills/ai-se-impact/SKILL.md','skills/ai-se-impact/references/classification.md']
const policy='.ai-se/runtime/policy.mjs'
const ledger='.ai-se/state/release.json'
const backup='.ai-se/state/previous.json'
const skills={codex:'.agents',claude:'.claude',copilot:'.github'}
const roleFile={
  codex:id=>'.codex/agents/'+id+'.toml',
  claude:id=>'.claude/agents/'+id+'.md',
  copilot:id=>'.github/agents/'+id+'.agent.md'
}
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
function fixtures(dir){
  save(join(dir,'.codex/hooks.json'),'{ "custom": 12345678901234567899 }\r\n')
  save(join(dir,'.claude/settings.json'),'{"theme":"dark"}')
  save(join(dir,'.github/hooks/ai-se.json'),'{"version":1,"hooks":{"preToolUse":[]}}\r\n')
  save(join(dir,'既存の原稿.txt'),'保持')
}

// Keep the expected delta independent of the update plan and of the new install.
function expectedDelta(products,previous,approved){
  const roles=[],refs=[],newRefs=[],bodies=[]
  if(!sameFactory.has(previous))bodies.push('ai-se-skill-factory')
  if(!sameMigration.has(previous))bodies.push('ai-se-migration')
  if(!sameImpact.has(previous)){
    bodies.push('ai-se-impact')
    if(previous!=='0.15.0')refs.push('ai-se-impact/references/classification.md')
  }
  if(previous==='0.15.0'||previous==='0.16.5'){
    roles.push('ai-se-skill-evaluator')
    refs.push('ai-se-impact/references/paths.md','ai-se-skill-factory/references/commands.md')
  }
  if(previous==='0.15.0'){
    roles.push('ai-se-analyst')
    for(const name of Object.keys(approved))if(!bodies.includes(name))bodies.push(name)
    newRefs.push('ai-se-deliverables/references/sync.md','ai-se-impact/references/classification.md')
    refs.push('ai-se-migration/references/compare.md','ai-se-skill-factory/references/cases.md',
      'ai-se-skill-factory/references/evaluation.md')
  }
  const edits=products.flatMap(p=>roles.map(roleFile[p])),additions=[]
  if(!samePolicy.has(previous))edits.push(policy)
  for(const p of products){
    if(p==='copilot'&&products.length>1)continue
    const prefix=skills[p]+'/skills/'
    for(const skill of bodies)edits.push(prefix+skill+'/SKILL.md')
    for(const ref of refs)edits.push(prefix+ref)
    for(const ref of newRefs)additions.push(prefix+ref)
  }
  return {edits:edits.sort(),additions:additions.sort()}
}
const payload=changes=>changes.filter(c=>!c.path.startsWith('.ai-se/state/'))
const byPath=(a,b)=>a.path<b.path?-1:a.path>b.path?1:0

// Even unchanged settings, roles, skills and runtime files must reject drift.
function editProbes(products,edits,additions){
  const hooks={codex:'.codex/hooks.json',claude:'.claude/settings.json',copilot:'.github/hooks/ai-se.json'}
  const paths=[...edits,policy,'.ai-se/runtime/hook.mjs']
  for(const p of products){
    paths.push(hooks[p],roleFile[p]('ai-se-analyst'))
    if(p==='copilot'&&products.length>1)continue
    for(const file of [factory+'/SKILL.md',migrationFile,...impactFiles]){
      const path=skills[p]+'/'+file
      if(!additions.includes(path))paths.push(path)
    }
  }
  return [...new Set(paths)].sort()
}
function checkRotation(dir,changes,previous){
  const state=changes.filter(c=>c.path.startsWith('.ai-se/state/'))
  assert.deepEqual(state.map(c=>c.path).sort(),[backup,ledger])
  for(const {path,from,to} of state){
    assert.notEqual(from,to)
    assert.equal(digest(fs.readFileSync(join(dir,path))),to)
  }
  assert.equal(read(join(dir,backup)).record.version,previous)
}

// Only edit an installation created under the disposable root. Verify the
// edited bytes and every other file before restoring this one test fixture.
function refuseEdit(dir,key,scope,attempt){
  const path=join(dir,key)
  const pristine=fs.readFileSync(path)
  fs.appendFileSync(path,'\n# ローカルの編集を保持\n')
  const frozen=scope()
  const diagnosis=doctor(dir)
  assert.equal(diagnosis.filesMatch,false)
  assert.deepEqual(diagnosis.changed,[key])
  assert.throws(attempt,/ローカル変更あり/)
  assert.deepEqual(scope(),frozen)
  fs.writeFileSync(path,pristine)
}

function refuseCollision(dir,key,scope,attempt){
  const path=join(dir,key)
  save(path,'手元の同名資料を保持\r\n')
  const frozen=scope()
  assert.throws(attempt,error=>error.message==='同名ファイルあり '+key)
  assert.deepEqual(scope(),frozen)
  fs.unlinkSync(path) // only the fixture created above
}

// Fail just before publishing the last project's new ledger. Observe the other
// projects and the changed last payload before checking compensation.
function interruptFleet(spec,contexts){
  const last=contexts.at(-1)
  const rename=fs.renameSync
  let injected=false
  const failure=new Error('最終先で台帳の書き込み失敗を模擬')
  const mocked=mock.method(fs,'renameSync',(from,to)=>{
    if(!injected&&to===join(last.dir,ledger)){
      injected=true
      for(const {dir} of contexts.slice(0,-1)){
        const state=doctor(dir)
        assert.ok(state.deploymentLocked&&state.filesMatch&&state.version===release)
      }
      for(const change of last.planned){
        const expected=change.path===ledger?change.from:change.to
        assert.equal(digest(fs.readFileSync(join(last.dir,change.path))),expected)
      }
      throw failure
    }
    return rename(from,to)
  })
  try{
    assert.throws(()=>fleet(spec,true),error=>error===failure)
    assert.ok(injected)
  }finally{mocked.mock.restore()}
}

async function run(path,root){
  const bytes=controlBytes(path,64*1024*1024)
  const archive=bytes&&digest(bytes)
  const pinned=archiveVersion(archive)
  assert.ok(pinned,'指定された旧版ZIPと一致しません')
  const old=join(root,'旧版')
  for(const [key,data] of unpack(bytes)){
    if(/^(roles|skills)\/|^(tools\/sources|src\/payload)\.json$|^src\/(distribution|policy|hook)\.mjs$/.test(key))
      save(join(old,key),data)
  }
  const prev=await import(pathToFileURL(join(old,'src/distribution.mjs')))
  assert.equal(prev.release,pinned)
  assert.notEqual(release,pinned)
  const approved=read(join(base,'test/bundles.json'))
  const from=digest(fs.readFileSync(join(old,'src/policy.mjs')))
  const to=digest(fs.readFileSync(join(base,'src/policy.mjs')))
  assert.equal(from===to,samePolicy.has(pinned))
  const policyChange=from===to?null:{path:policy,from,to}
  const skillChange=path=>({
    path,from:fs.existsSync(join(old,path))?digest(fs.readFileSync(join(old,path))):null,
    to:digest(fs.readFileSync(join(base,path)))
  })
  const factoryBody=skillChange(factory+'/SKILL.md')
  assert.ok(factoryBody.from)
  assert.equal(factoryBody.from===factoryBody.to,sameFactory.has(pinned))
  const factoryChange=sameFactory.has(pinned)?null:factoryBody
  const factoryBundle={from:bundleHash(skillFiles(join(old,factory))),to:approved['ai-se-skill-factory']}
  assert.equal(factoryBundle.from===factoryBundle.to,sameFactory.has(pinned))
  assert.equal(bundleHash(skillFiles(join(base,factory))),factoryBundle.to)
  const factoryBundleChange=sameFactory.has(pinned)?null:factoryBundle
  function checkFactory(dir,products,expected){
    for(const p of products){
      if(p==='copilot'&&products.length>1)continue
      assert.equal(bundleHash(skillFiles(join(dir,skills[p],factory))),expected)
    }
  }
  const migration=skillChange(migrationFile)
  assert.ok(migration.from)
  assert.equal(migration.from===migration.to,sameMigration.has(pinned))
  const migrationChange=sameMigration.has(pinned)?null:migration
  const impactChanges=impactFiles.map(skillChange).filter(({from,to})=>from!==to)
  assert.equal(impactChanges.length,sameImpact.has(pinned)?0:2)
  assert.equal(combinations.length,7)
  assert.equal(Object.keys(approved).length,15)
  const contexts=combinations.map(products=>{
    const dir=join(root,products.join(' '))
    fixtures(dir)
    const original=snapshot(dir)
    prev.deploy('install',dir,products,true)
    checkFactory(dir,products,factoryBundle.from)
    assert.equal(doctor(dir).version,prev.release)
    assert.ok(doctor(dir).filesMatch)
    const installed=snapshot(dir,true)
    const initial=snapshot(dir)
    const planned=deploy('update',dir).changes
    assert.deepEqual(snapshot(dir),initial)
    for(const {path,from} of planned)assert.equal(from,initial[path]?.[0]??null)
    const clean=join(root,'新規',products.join(' '))
    fixtures(clean)
    deploy('install',clean,products,true)
    const updated=snapshot(clean,true)
    const {edits,additions}=expectedDelta(products,prev.release,approved)
    assert.deepEqual([...Object.keys(installed),...additions].sort(),Object.keys(updated).sort())
    assert.deepEqual(Object.keys(installed).filter(k=>installed[k][0]!==updated[k][0]).sort(),edits)
    const expected=[...edits,...additions].sort().map(path=>({path,from:installed[path]?.[0]??null,to:updated[path][0]}))
    assert.deepEqual(payload(planned).sort(byPath),expected)
    assert.deepEqual(planned.find(c=>c.path===policy)??null,policyChange)
    for(const p of products){
      if(p==='copilot'&&products.length>1)continue
      for(const change of [factoryChange,migrationChange,...impactChanges].filter(Boolean)){
        const path=skills[p]+'/'+change.path
        assert.deepEqual(planned.find(c=>c.path===path),{...change,path})
      }
    }
    const attempt=()=>deploy('update',dir,undefined,true)
    const probes=editProbes(products,edits,additions)
    for(const key of probes)refuseEdit(dir,key,()=>snapshot(dir),attempt)
    for(const key of additions)refuseCollision(dir,key,()=>snapshot(dir),attempt)
    assert.deepEqual(snapshot(dir),initial)
    return {dir,products,original,installed,updated,planned,probes,additions}
  })
  const targets=contexts.map(({dir,products})=>({dir,products}))
  const spec={version:release,operation:'update',targets}
  const snapshotAll=()=>targets.map(t=>snapshot(t.dir))
  const pristine=snapshotAll()
  const last=contexts.at(-1)
  for(const key of last.probes)
    refuseEdit(last.dir,key,snapshotAll,()=>fleet(spec,true))
  for(const key of last.additions)
    refuseCollision(last.dir,key,snapshotAll,()=>fleet(spec,true))
  function lockedFleet(){
    const lock=join(last.dir,'.ai-se/deploy.lock')
    save(lock,'fixture')
    const locked=snapshotAll()
    assert.ok(doctor(last.dir).deploymentLocked)
    assert.throws(()=>fleet(spec,true),/lock|ロック/)
    assert.deepEqual(snapshotAll(),locked)
    fs.unlinkSync(lock) // only the fixture created here
  }
  lockedFleet()
  assert.deepEqual(snapshotAll(),pristine)
  interruptFleet(spec,contexts)
  assert.deepEqual(snapshotAll(),pristine)
  const batch=fleet(spec,true)
  assert.deepEqual(batch.map(p=>p.changes),contexts.map(c=>c.planned))
  lockedFleet()

  for(const {dir,products,original,installed,updated,planned} of contexts){
    checkRotation(dir,planned,prev.release)
    const state=doctor(dir)
    assert.ok(state.filesMatch&&!state.deploymentLocked&&state.version===release)
    assert.deepEqual(snapshot(dir,true),updated)
    for(const [product,prefix] of Object.entries(skills)){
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
    function rollback(){
      const result=deploy('rollback',dir,undefined,true)
      checkRotation(dir,result.changes,release)
      const reverse=payload(planned).map(({path,from,to})=>({path,from:to,to:from}))
      assert.deepEqual(payload(result.changes).sort(byPath),reverse.sort(byPath))
      assert.equal(doctor(dir).version,prev.release)
      assert.ok(doctor(dir).filesMatch)
      assert.deepEqual(snapshot(dir,true),installed)
      checkFactory(dir,products,factoryBundle.from)
    }
    rollback()
    // The second update has a rotated backup, so compare the payload plan only.
    const retry=deploy('update',dir,undefined,true)
    checkRotation(dir,retry.changes,prev.release)
    assert.deepEqual(payload(retry.changes),payload(planned))
    assert.ok(doctor(dir).filesMatch&&doctor(dir).version===release)
    assert.deepEqual(snapshot(dir,true),updated)
    checkFactory(dir,products,factoryBundle.to)
    rollback()
    deploy('uninstall',dir,undefined,true)
    assert.deepEqual(snapshot(dir),original)
  }
  return {release,previous:prev.release,archive,combinations,policyChange,impactChanges,migrationChange,
    factoryChange,factoryBundleChange,reviewedSkills:Object.keys(approved).length,
    verifiedPlans:contexts.map(({products,planned})=>({products,changes:planned.slice().sort(byPath)})),
    verifiedPayloadChanges:contexts.reduce((sum,c)=>sum+payload(c.planned).length,0),
    verifiedStateChanges:contexts.reduce((sum,c)=>sum+c.planned.length-payload(c.planned).length,0),
    refusedLocalEdits:contexts.map(c=>({products:c.products,paths:c.probes})),
    refusedFleetEdits:last.probes,refusedEditChanges:0,
    refusedLocalCollisions:contexts.map(c=>({products:c.products,paths:c.additions})),
    refusedFleetCollisions:last.additions,refusedCollisionChanges:0,
    lockedFleetChecks:['before-update','after-update'],matchedFreshInstalls:contexts.length,
    interruptedFleet:{failure:'last-ledger-rename',restoredProjects:contexts.length,retry:true},
    updateMethods:['fleet','single'],
    updateAndRollback:true,lockedFleetChanges:0,originalFilesRestored:true,productExecution:false}
}
if(import.meta.main){
  if(process.argv.length!==3)throw Error('node tools/upgrade.mjs OLD.zip  ('+[...archives.values()].join(' / ')+')')
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'旧版 復帰-'))
  try{console.log(JSON.stringify(await run(process.argv[2],fs.realpathSync(temp.path)),null,2))}
  finally{temp.remove()}
}

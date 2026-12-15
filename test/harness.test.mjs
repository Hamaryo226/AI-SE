import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {base,deploy,doctor,products} from '../src/distribution.mjs'
import {digest} from '../src/policy.mjs'
import {levels,template,invoke,validate} from '../src/harness.mjs'

function example(){
  const q=template()
  q.project='DEMO'
  q.revision='R1'
  for(const name of Object.keys(q.controls))q.controls[name]='架空の検査条件 '+name
  q.requirements=[{id:'F01',expected:'正の整数だけを受理'}]
  q.sources=['lib.mjs']
  q.tests=['check.test.mjs']
  for(const level of levels)q.plan[level]=[{id:'case_'+level,requirement:'F01',expected:'境界値を検証 '+level}]
  return q
}
function project(t){
  const tmp=fs.mkdtempDisposableSync(join(tmpdir(),'ai-se-quality-'))
  t.after(()=>tmp.remove())
  const dir=fs.realpathSync(tmp.path)
  const write=(path,data)=>{
    const file=join(dir,path)
    fs.mkdirSync(join(file,'..'),{recursive:true})
    fs.writeFileSync(file,typeof data==='string'?data:JSON.stringify(data))
  }
  const run=(op,flag)=>invoke([op,dir,...(flag?[flag]:[])])
  const plan=example()
  const save=()=>write('.ai-se/quality.json',plan)
  const tests=levels.map(level=>"test('case_"+level+" boundary',()=>assert.equal(positive(0),false))").join('\n')
  write('lib.mjs','export const positive=n=>n>0')
  write('check.test.mjs',"import test from 'node:test';import assert from 'node:assert/strict';import {positive} from './lib.mjs'\n"+tests)
  return {dir,write,run,save,plan}
}
test('設計前は不合格、初期化は明示時のみ、再初期化しない',t=>{
  const {dir,run,save}=project(t)
  assert.equal(run('init').created,false)
  assert.throws(()=>run('preflight'))
  assert.equal(run('init','--apply').created,true)
  assert.throws(()=>run('preflight'))
  save()
  assert.throws(()=>run('init','--apply'))
  assert.equal(run('preflight').levels,12)
  const cli=spawnSync(process.execPath,[join(base,'ai-se.mjs'),'quality','preflight',dir],{encoding:'utf8'})
  assert.equal(cli.status,0,cli.stderr)
  assert.equal(JSON.parse(cli.stdout).cases.length,12)
})
for(const level of levels)test('試験の欠落を拒否 '+level,()=>{
  const q=example()
  q.plan[level]=[]
  assert.throws(()=>validate(q))
})
for(const name of Object.keys(template().controls))test('対策未定を拒否 '+name,()=>{
  const q=example()
  q.controls[name]='TODO'
  assert.throws(()=>validate(q))
})
for(const product of products)test(product+' 導入したHookで対象と計画を照合',t=>{
  const {dir,save,run}=project(t)
  deploy('install',dir,[product],true)
  assert.equal(doctor(dir).filesMatch,true)
  const call=(tool_name,tool_input)=>{
    const input=JSON.stringify(product==='copilot'?{toolName:tool_name,toolArgs:JSON.stringify(tool_input)}:{tool_name,tool_input})
    const r=spawnSync(process.execPath,['.ai-se/runtime/hook.mjs',product,'pre'],{cwd:dir,input,encoding:'utf8'})
    assert.equal(r.status,0,r.stderr)
    const decision=JSON.parse(r.stdout)
    return (decision.hookSpecificOutput??decision).permissionDecision
  }
  const edit=path=>call('write',{path})
  assert.equal(edit('lib.mjs'),'deny')
  assert.equal(call('read',{path:'lib.mjs'}),undefined)
  save()
  assert.equal(edit('lib.mjs'),undefined)
  assert.equal(edit('check.test.mjs'),undefined)
  assert.equal(edit('outside.mjs'),'deny')
  assert.equal(edit('.ai-se/quality.json'),'deny')
  assert.equal(call('apply_patch',{patch:'*** Begin Patch\n*** Update File: lib.mjs\n*** Move to: other.mjs\n*** End Patch'}),'deny')
  assert.deepEqual(deploy('update',dir,undefined,true).changes,[])
  deploy('uninstall',dir,undefined,true)
  assert.equal(run('preflight').project,'DEMO')
  assert.equal(fs.existsSync(join(dir,'.ai-se/runtime/harness.mjs')),false)
})
test('証跡・版・網羅率・重複・失敗・未実施を独立に照合',t=>{
  const {dir,write,run,save,plan}=project(t)
  save()
  const state=run('snapshot')
  const report={fingerprint:state.fingerprint,environment:'local',coverage:plan.coverage,
    results:state.cases.map(id=>({id,status:'pass',evidence:digest('synthetic results')}))}
  const verify=data=>{write('report.json',data);return run('verify',join(dir,'report.json'))}
  const proof='.ai-se/evidence/'+report.results[0].evidence+'.log'
  assert.throws(()=>verify(report),/証跡/)
  write(proof,'wrong bytes')
  assert.throws(()=>verify(report),/証跡/)
  write(proof,'synthetic results')
  assert.equal(verify(report).accepted,false)
  for(const change of [r=>r.results.pop(),r=>r.results[1]=r.results[0],r=>r.results[0].status='skip',
    r=>r.results[0].status='fail',r=>r.results[0].evidence='',r=>r.coverage.lines--,r=>r.environment='']){
    const copy=structuredClone(report)
    change(copy)
    assert.throws(()=>verify(copy))
  }
  write('lib.mjs','changed')
  assert.throws(()=>verify(report))
})
test('Node実行は許可リスト必須。実行したテストの失敗を拒否',t=>{
  const {run,write,save}=project(t)
  save()
  assert.throws(()=>run('run'),/許可リスト/)
  write('.ai-se/policies/organization.json',{commands:['node --test --test-reporter=tap --experimental-test-coverage --test-coverage-include=lib.mjs check.test.mjs']})
  assert.equal(run('run').passed,12)
  write('lib.mjs','export const positive=n=>n>=0')
  assert.throws(()=>run('run'),/失敗/)
})
for(let mask=1;mask<8;mask++)test('候補版の構成別更新・復帰 '+mask,async t=>{
  const {deployPreview}=await import('../src/distribution.mjs')
  const {dir,save}=project(t)
  const targets=products.filter((_,i)=>mask & (1<<i))
  deploy('install',dir,targets,true)
  save()
  const before=doctor(dir)
  const preview=await deployPreview('update',dir)
  assert.ok(preview.changes.length>0)
  assert.deepEqual(doctor(dir),before)
  assert.deepEqual((await deployPreview('update',dir,targets,true)).changes,preview.changes)
  assert.equal(doctor(dir).version,'0.16.42')
  assert.equal(doctor(dir).filesMatch,true)
  assert.equal(doctor(dir).harness,'quality/v1')
  assert.deepEqual((await deployPreview('update',dir)).changes,[])
  assert.throws(()=>deploy('update',dir),/旧版/)
  const local=spawnSync(process.execPath,['.ai-se/runtime/harness.mjs','preflight','.'],{cwd:dir,encoding:'utf8'})
  assert.equal(local.status,0,local.stderr)
  const snap=spawnSync(process.execPath,['.ai-se/runtime/harness.mjs','snapshot','.'],{cwd:dir,encoding:'utf8'})
  assert.equal(snap.status,0,snap.stderr)
  assert.equal(JSON.parse(snap.stdout).fingerprint,invoke(['snapshot',dir]).fingerprint)
  const folders={codex:'.agents',claude:'.claude',copilot:'.github'}
  for(const target of targets){
    if(target==='copilot'&&targets.length>1)continue
    for(const skill of ['design','implement','quality','review','release']){
      assert.match(fs.readFileSync(join(dir,folders[target],'skills','ai-se-'+skill,'SKILL.md'),'utf8'),/開発ハーネス v1/)
    }
  }
  deploy('rollback',dir,targets,true)
  assert.deepEqual(doctor(dir),before)
  deploy('uninstall',dir,targets,true)
  assert.ok(fs.existsSync(join(dir,'.ai-se/quality.json')))
})
test('計画の重複キー、対象外パス、リンク、要件の抜けを拒否',t=>{
  const {dir,plan,write,save,run}=project(t)
  write('.ai-se/quality.json','{"project":"X",'+JSON.stringify(plan).slice(1))
  assert.throws(()=>run('preflight'))
  for(const path of ['../test.js','/tmp/a','.ai-se/quality.json','lib.mjs/../a','a.key','a\\b','check.test.mjs']){
    assert.throws(()=>validate({...plan,sources:[path]}))
  }
  save()
  fs.symlinkSync('lib.mjs',join(dir,'alias.mjs'))
  plan.sources=['alias.mjs']
  save()
  assert.throws(()=>run('snapshot'),/リンク/)
  plan.requirements.push({id:'F02',expected:'別要件の確認'})
  assert.throws(()=>validate(plan),/受入試験不足/)
})
test('入れ子のソースを計測し、未計測・スキップ・試験中の変更を拒否',t=>{
  const {plan,dir,run,write,save}=project(t)
  fs.mkdirSync(join(dir,'src'))
  fs.renameSync(join(dir,'lib.mjs'),join(dir,'src/lib.mjs'))
  plan.sources=['src/lib.mjs']
  const tests=fs.readFileSync(join(dir,'check.test.mjs'),'utf8').replace('./lib.mjs','./src/lib.mjs')
  const approve=()=>{
    save()
    const {nodeCommand}=run('preflight')
    write('.ai-se/policies/organization.json',{commands:[nodeCommand]})
  }
  approve()
  write('check.test.mjs',tests)
  assert.equal(run('run').passed,12)
  write('check.test.mjs',tests.replace("test('case_unit","test.skip('case_unit"))
  assert.throws(()=>run('run'),/試験件数/)
  write('check.test.mjs',tests+"\nimport fs from 'node:fs';fs.appendFileSync('src/lib.mjs',' ')")
  assert.throws(()=>run('run'),/対象版/)
  write('check.test.mjs',tests)
  write('src/unused.mjs','export const other=1')
  plan.sources.push('src/unused.mjs')
  approve()
  assert.throws(()=>run('run'),/計測対象/)
})
test('実例は12区分すべての期待値を持つ',()=>{
  const q=JSON.parse(fs.readFileSync(join(base,'examples/quality.json')))
  const cases=validate(q)
  assert.equal(new Set(cases.map(c=>c.expected)).size,12)
})

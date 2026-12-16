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
  assert.throws(()=>run('run'),/Node 計測対象の不足/)
})
test('実例は12区分すべての期待値を持つ',()=>{
  const q=JSON.parse(fs.readFileSync(join(base,'examples/quality.json')))
  const cases=validate(q)
  assert.equal(new Set(cases.map(c=>c.expected)).size,12)
})

function approved(t){
  const p=project(t)
  p.save()
  p.write('.ai-se/policies/organization.json',{commands:[p.run('preflight').nodeCommand]})
  const out=join(p.dir,'proof')
  const verify=()=>p.run('verify',join(out,'report.json'))
  return {...p,out,verify}
}
test('再照合、既存出力保護、ログ非保存、改変と欠落',t=>{
  const {dir,run,out,verify}=approved(t)
  fs.appendFileSync(join(dir,'check.test.mjs'),"\nconsole.log('PRIVATE-SENTINEL')")
  const r=run('run',out)
  assert.equal(r.readyForReview,false)
  assert.equal(verify().evidenceHash,r.evidenceHash)
  assert.equal(verify().adapter,'replay')
  assert.throws(()=>run('run',out),/EEXIST/)
  const path=join(out,r.evidenceHash+'.json')
  assert.doesNotMatch(fs.readFileSync(path,'utf8'),/PRIVATE-SENTINEL/)
  fs.appendFileSync(path,' ')
  assert.throws(verify,/証跡/)
  fs.unlinkSync(path)
  assert.throws(verify,/証跡/)
})
test('前版と試験中断を拒否し未完の目録を作らない',t=>{
  const {run,plan,save,out,verify,write,dir}=approved(t)
  run('run',out)
  plan.revision='R2'
  save()
  assert.throws(verify,/対象版/)
  write(plan.tests[0],'process.exit(2)')
  assert.throws(()=>run('run',join(dir,'partial')),/中断/)
  assert.equal(fs.existsSync(join(dir,'partial')),false)
})
const oracles={
  unit:{checks:3,mismatches:0},
  integration:{entries:1,audits:1},
  api:{status:400},
  e2e:{device:'desktop',engine:'webkit',reloadConfirmed:true},
  security:{hidden:true,denied:true},
  concurrency:{attempts:2,successes:1,commits:1},
  performance:{size:10000,requests:1000,parallel:4,durationMs:1000,p95Ms:200,failureRate:0},
  recovery:{checkpoint:'audit',restored:[]},
  accessibility:{device:'desktop',engine:'webkit',keyboard:true,focus:true},
  migration:{compared:100,mismatches:0},
  regression:{replays:1,added:0},
  acceptance:{completed:true,duplicateRejected:true}
}
function measuredFixture(t){
  const p=approved(t)
  const records=[]
  for(const level of levels){
    const row=p.plan.plan[level][0]
    row.measurement={condition:'fixture '+level,basis:'spec '+level,kind:'synthetic',oracle:oracles[level]}
    records.push({id:row.id,status:'pass',observed:structuredClone(oracles[level])})
  }
  p.save()
  const proof={format:'ai-se/observations/v2',origin:'reported',context:p.run('snapshot').context,
    environment:'fixture',coverage:p.plan.coverage,records}
  function replay(data=proof){
    const bytes=JSON.stringify(data)
    const evidence=digest(bytes)
    p.write(evidence+'.json',bytes)
    p.write('report.json',{format:data.format,origin:data.origin,evidence})
    return p.run('verify',join(p.dir,'report.json'))
  }
  return {...p,proof,replay}
}
test('共通証跡の12区分を再判定。合成と未測定は保留',t=>{
  const {proof,replay}=measuredFixture(t)
  assert.equal(replay().readyForReview,false)
  assert.equal(replay().table.filter(x=>x.verdict==='synthetic').length,12)
  proof.records[3].observed=null
  assert.equal(replay().table[3].verdict,'unmeasured')
  proof.records[5].observed.commits=2
  assert.equal(replay().table[5].verdict,'mismatch')
  proof.records[6].observed.p95Ms=200.01
  assert.equal(replay().table[6].verdict,'mismatch')
  proof.records[6].observed.failureRate=1.01
  assert.throws(()=>replay(),/観測値/)
})
function addCaptures(proof){
  proof.format='ai-se/observations/v3'
  proof.execution={id:'01234567-89ab-4def-abcd-0123456789ab',started:1,finished:2,
    files:['lib.mjs'],commandHash:digest('synthetic runner')}
  const samples=[
    ['assertions',[true,true,true]],['readback',[[1],[7]]],['response',[400]],
    ['ui',['macos',15,20,true]],['access',[true,true]],
    ['transactions',[[true,true],[false,false]]],
    ['timings',Array.from({length:1000},()=>[200,true])],
    ['restore',['audit']],['assistive',['macos',15,20,true,true]],
    ['comparison',Array(100).fill(true)],['replay',[1,1]],['workflow',[true,true]]
  ]
  proof.records.forEach((row,i)=>{
    const [sensor,values]=samples[i]
    row.capture={kind:'measured',sensor,samples:values}
  })
}
test('判定器の合成入力で全行一致と一行不足を区別',t=>{
  const {plan,save,run,replay,proof}=measuredFixture(t)
  for(const level of levels)plan.plan[level][0].measurement.kind='measured'
  save()
  proof.context=run('snapshot').context
  assert.equal(replay().readyForReview,false)
  assert.equal(replay().counts.unsubstantiated,12)
  addCaptures(proof)
  assert.equal(replay().readyForReview,true)
  assert.equal(replay().accepted,false)
  for(const row of proof.records){
    const copy=structuredClone(proof)
    Object.assign(copy.records.find(r=>r.id===row.id),{observed:null,capture:null})
    assert.equal(replay(copy).readyForReview,false)
  }
})
test('ハッシュを再計算しても改名・別ID・skip・増減・自由文を拒否',t=>{
  const {proof,replay}=measuredFixture(t)
  for(const mutate of [a=>a[1].observed=a[0].observed,a=>a[1].id='unknown',
    a=>a[0].status='skip',a=>a.push(a[0]),a=>a.pop(),a=>a[0].observed.secret='example']){
    const copy=structuredClone(proof)
    mutate(copy.records)
    assert.throws(()=>replay(copy),/観測項目|必須試験数|未定義/)
  }
})
test('Nodeの診断と直前の試験IDを照合、別IDは拒否',t=>{
  const {dir,run,out,verify,plan,save,write}=approved(t)
  plan.plan.unit[0].measurement={condition:'境界値の確認',basis:'SPEC-U',kind:'synthetic',oracle:{checks:1,mismatches:0}}
  save()
  const tests=fs.readFileSync(join(dir,plan.tests[0]),'utf8')
  const code=tests.replace('()=>assert', 't=>{t.diagnostic(\'AISE {"id":"case_unit","observed":{"checks":1,"mismatches":0}}\');assert').replace('false))','false)})')
  write(plan.tests[0],code)
  run('run',out)
  assert.equal(verify().table[0].verdict,'synthetic')
  write(plan.tests[0],code.replace('"case_unit"','"other"'))
  assert.throws(()=>run('run'),/観測ID/)
})
test('下限は任意、同値を許可し変更後に旧結果を無効化',t=>{
  const {run,write,out,verify,plan,save}=approved(t)
  assert.equal(run('preflight').thresholds.floor,null)
  run('run',out)
  write('.ai-se/coverage-floor.json',plan.coverage)
  assert.throws(verify,/対象版/)
  assert.deepEqual(run('preflight').thresholds.floor,plan.coverage)
  write('.ai-se/coverage-floor.json',{...plan.coverage,lines:99})
  assert.throws(()=>run('preflight'),/下限/)
  plan.coverage.lines=99
  save()
  assert.equal(run('preflight').thresholds.plan.lines,99)
  write('.ai-se/coverage-floor.json',null)
  assert.throws(()=>run('preflight'),/coverage/)
})
test('scope は移動の両端と最新計画を検査',t=>{
  const {dir,plan,save}=approved(t)
  const scope=(...paths)=>invoke(['scope',dir,...paths])
  scope('lib.mjs','check.test.mjs')
  assert.throws(()=>scope('other','lib.mjs'),/対象外/)
  assert.throws(()=>scope('lib.mjs','other'),/対象外/)
  plan.controls.assets=''
  save()
  assert.throws(()=>scope('lib.mjs'),/未記入/)
})
test('計画本文だけの変更で再照合を拒否。逆戻りには管理が必要',t=>{
  const {plan,save,out,run,verify}=approved(t)
  run('run',out)
  plan.controls.rollback+=' (改訂)'
  save()
  assert.throws(verify,/対象版/)
})
test('別要件に受入だけを追加しても12区分の網羅に昇格しない',t=>{
  const {plan,save,run,replay,proof}=measuredFixture(t)
  for(const level of levels)plan.plan[level][0].measurement.kind='measured'
  plan.requirements.push({id:'F02',expected:'追加条件の確認'})
  const second=structuredClone(plan.plan.acceptance[0])
  second.measurement.condition='別要件に固有の手順'
  plan.plan.acceptance.push({...second,id:'second',requirement:'F02'})
  addCaptures(proof)
  proof.records.push({...proof.records.at(-1),id:'second'})
  save()
  proof.context=run('snapshot').context
  const v=replay()
  assert.equal(v.readyForReview,false)
  assert.deepEqual(v.duplicates,[])
  assert.deepEqual(v.gaps,[{requirement:'F02',missing:levels.filter(l=>l!=='acceptance')}])
})
test('既存の証跡出力先なら試験を実行する前に止める',t=>{
  const {dir,run,out,write,plan}=approved(t)
  fs.mkdirSync(out)
  fs.appendFileSync(join(dir,plan.tests[0]),"\nimport fs from 'node:fs';fs.writeFileSync('ran','1')")
  assert.throws(()=>run('run',out),/EEXIST/)
  assert.equal(fs.existsSync(join(dir,'ran')),false)
})
test('実行ごとの識別、目録の独立照合、目録改変と版の取り違え',t=>{
  const {dir,run,out}=approved(t)
  const a=run('run',out),b=run('run')
  assert.notEqual(a.execution.id,b.execution.id)
  assert.notEqual(a.evidenceHash,b.evidenceHash)
  const report=join(out,'report.json')
  const check=pin=>invoke(['verify',dir,report,pin])
  assert.deepEqual(check(a.reportHash).execution,a.execution)
  assert.throws(()=>check(b.reportHash),/目録/)
  fs.appendFileSync(report,' ')
  assert.throws(()=>check(a.reportHash),/目録/)
})
test('試験中に一度変更して同じバイト列に戻したソースと計画を拒否',t=>{
  const {dir,run,out,plan,write}=approved(t)
  const original=fs.readFileSync(join(dir,plan.tests[0]),'utf8')
  for(const path of ['lib.mjs','.ai-se/quality.json','.ai-se/policies/organization.json']){
    write(plan.tests[0],original+"\nimport fs from 'node:fs';const p='"+path+"';const b=fs.readFileSync(p);fs.appendFileSync(p,' ');fs.writeFileSync(p,b)")
    assert.throws(()=>run('run',out),/試験中/)
    assert.equal(fs.existsSync(out),false)
  }
})
test('中断した出力と実行中の出力先競合で既存証拠を維持',t=>{
  const {dir,plan,run,out,verify}=approved(t)
  fs.appendFileSync(join(dir,plan.tests[0]),"\nimport fs from 'node:fs';fs.mkdirSync('proof');fs.writeFileSync('proof/keep','prior')")
  assert.throws(()=>run('run',out),/EEXIST/)
  assert.equal(fs.readFileSync(join(out,'keep'),'utf8'),'prior')
  assert.throws(verify,/結果ファイル/)
})
test('全12区分で試料の矛盾を拒否し、合成の申告を実測に昇格しない',t=>{
  const {plan,save,run,replay,proof}=measuredFixture(t)
  for(const level of levels)plan.plan[level][0].measurement.kind='measured'
  save()
  proof.context=run('snapshot').context
  addCaptures(proof)
  for(const [i,row] of proof.records.entries()){
    const copy=structuredClone(proof)
    const target=copy.records[i]
    target.capture.samples[0]=null
    assert.throws(()=>replay(copy),/試料/,row.id)
    target.capture={kind:'synthetic'}
    const result=replay(copy)
    assert.equal(result.readyForReview,false)
    assert.equal(result.counts.synthetic,1)
  }
  proof.records[6].capture.samples[0][1]=false
  assert.throws(()=>replay(),/試料/)
})
test('実行情報の測定対象不足・時刻逆転・実行種別の不一致を拒否',t=>{
  const {proof,replay}=measuredFixture(t)
  addCaptures(proof)
  for(const mutate of [p=>p.execution.files=[],p=>p.execution.finished=0,
    p=>p.execution.id='copy',p=>p.origin='node',p=>p.records[2].capture.sensor='ui']){
    const copy=structuredClone(proof)
    mutate(copy)
    assert.throws(()=>replay(copy),/計測対象|時刻|実行ID|実行許可|区分/)
  }
})
test('件数の逆転・試料から求めたp95との不一致を拒否',t=>{
  const {proof,replay,plan}=measuredFixture(t)
  for(const level of ['unit','migration']){
    const q=structuredClone(plan)
    q.plan[level][0].measurement.oracle.mismatches=101
    assert.throws(()=>validate(q),/件数/)
  }
  addCaptures(proof)
  proof.records[6].capture.samples=Array.from({length:1000},(_,i)=>[i<950?199:200,true])
  assert.throws(()=>replay(),/試料/)
  proof.records[6].observed.p95Ms=199
  assert.equal(replay().table[6].verdict,'synthetic')
})
test('未作成の親子ファイル衝突と相対表記の照合',t=>{
  const {plan,dir}=approved(t)
  invoke(['scope',dir,'./lib.mjs','./check.test.mjs'])
  assert.throws(()=>validate({...plan,sources:['lib','Lib/sub/other.mjs']}),/対象パス/)
  assert.throws(()=>validate({...plan,tests:['lib.mjs/sub.mjs']}),/対象パス/)
})
test('明示した gate 操作は審査保留時に非ゼロで終了',t=>{
  const {dir,run,out}=approved(t)
  const direct=run('run',out)
  const args=[join(base,'ai-se.mjs'),'quality','gate',dir,join(out,'report.json'),direct.reportHash]
  const cli=spawnSync(process.execPath,args,{encoding:'utf8',timeout:5000})
  assert.equal(cli.status,1)
  assert.match(cli.stderr,/審査保留/)
})
test('判定器の整合する合成入力のみでgateの成功経路を検査',t=>{
  const {dir,plan,save,run,proof,replay}=measuredFixture(t)
  for(const level of levels)plan.plan[level][0].measurement.kind='measured'
  save()
  proof.context=run('snapshot').context
  addCaptures(proof)
  const {reportHash}=replay()
  const decision=invoke(['gate',dir,join(dir,'report.json'),reportHash])
  assert.equal(decision.pinned,true)
  assert.equal(decision.accepted,false)
  assert.equal(decision.origin,'reported')
})
test('組織許可がない時は子プロセスを起動しない',t=>{
  const {dir,plan,save,run}=project(t)
  save()
  fs.appendFileSync(join(dir,plan.tests[0]),"\nimport fs from 'node:fs';fs.writeFileSync('ran','1')")
  assert.throws(()=>run('run'),/許可/)
  assert.equal(fs.existsSync(join(dir,'ran')),false)
})
test('Nodeから取得した単体試料の確認と実測計画への合成混入を検出',t=>{
  const {dir,plan,save,run,write,out,verify}=approved(t)
  plan.plan.unit[0].measurement={condition:'境界入力を3件確認',basis:'SPEC-BOUND',kind:'measured',oracle:{checks:3,mismatches:0}}
  save()
  const original=fs.readFileSync(join(dir,plan.tests[0]),'utf8')
  const body="t=>{const samples=[!positive(-1),!positive(0),positive(1)];t.diagnostic('AISE '+JSON.stringify({id:'case_unit',observed:{checks:samples.length,mismatches:samples.filter(x=>!x).length},capture:{kind:'measured',sensor:'assertions',samples}}))}"
  const testCode=original.replace('()=>assert.equal(positive(0),false)',body)
  write(plan.tests[0],testCode)
  const v=run('run',out)
  assert.equal(v.counts.measured,1)
  assert.equal(v.counts.unmeasured,11)
  assert.deepEqual(verify().table,v.table)
  assert.equal(v.readyForReview,false)
  write(plan.tests[0],testCode.replace("kind:'measured',sensor:'assertions',samples","kind:'synthetic'"))
  assert.equal(run('run').table[0].verdict,'synthetic')
})
test('不正な診断に含む自由文と試料を永続化しない',t=>{
  const {dir,plan,save,run,write,out}=approved(t)
  plan.plan.unit[0].measurement={condition:'境界入力の検査',basis:'SPEC-BOUND',kind:'measured',oracle:{checks:1,mismatches:0}}
  save()
  const source=fs.readFileSync(join(dir,plan.tests[0]),'utf8')
  const data={id:'case_unit',observed:{checks:1,mismatches:0},capture:{kind:'measured',sensor:'assertions',samples:['PRIVATE-SENTINEL']}}
  write(plan.tests[0],source.replace('()=>assert.equal(positive(0),false)',"t=>t.diagnostic('AISE "+JSON.stringify(data)+"')"))
  assert.throws(()=>run('run',out),/試料/)
  assert.equal(fs.existsSync(out),false)
})
test('試験IDだけ変更した実測記録の重複を保留し独立条件の共通ログは許可',t=>{
  const {plan,save,run,proof,replay}=measuredFixture(t)
  for(const level of levels)plan.plan[level][0].measurement.kind='measured'
  addCaptures(proof)
  const extra=structuredClone(plan.plan.unit[0])
  extra.id='renamed'
  plan.plan.unit.push(extra)
  proof.records.push({...proof.records[0],id:extra.id})
  save()
  proof.context=run('snapshot').context
  assert.equal(replay().readyForReview,false)
  assert.deepEqual(replay().duplicates,[['case_unit','renamed']])
  extra.measurement.condition='別の上限値を照合'
  save()
  proof.context=run('snapshot').context
  assert.equal(replay().readyForReview,true)
})

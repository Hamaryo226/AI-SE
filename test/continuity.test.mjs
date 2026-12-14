import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,readFileSync,mkdirSync,writeFileSync,mkdtempDisposableSync,linkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {base,release} from '../src/distribution.mjs'
import {compact,checkpoint,resume,revisionId} from '../src/continuity.mjs'
import {digest,read} from '../src/policy.mjs'
import {replay} from '../tools/continuity.mjs'
const root=join(base,'examples/story')
const sample=()=>read(join(root,'history.json'))
const activeSample=name=>read(join(base,'evidence/runtime-v15',name+'.json'))
const saved=name=>read(join(base,'evidence/continuity-v12',name+'.json'))
const encode=data=>JSON.stringify(data,null,2)+'\n'
function fixture(t){
  const dir=mkdtempDisposableSync(join(tmpdir(),'担当 交代-'))
  t.after(()=>dir.remove())
  const project=join(dir.path,'架空 案件')
  cpSync(root,project,{recursive:true})
  return {project,memo:join(dir.path,'メモ.json'),input:join(project,'history.json')}
}
function cli(...args){
  return spawnSync(process.execPath,[join(base,'ai-se.mjs'),...args],{encoding:'utf8',timeout:15000})
}

test('A07 仕様3版、5差分の観測値、訂正と未確認を照合。最新の試験と他版の結果を分離',()=>{
  const r=replay()
  assert.deepEqual(r,activeSample('replay'))
  const history=sample()
  const memo=compact(root,history)
  assert.deepEqual(memo,activeSample('checkpoint'))
  assert.ok(memo.results.every(t=>t.testOwner===null))
  assert.equal(memo.version,3)
  assert.equal(memo.unapplied.file,'v5.diff')
  assert.equal(memo.review.status,'pending')
  assert.equal(memo.approvalTransferred,false)
  assert.equal(memo.startNextSprint,false)
  assert.equal(memo.humanAcceptance,'pending')
  assert.equal(memo.mode,'inspect-only')
  assert.deepEqual(memo.questions.map(q=>q.id),['Q-01','Q-02'])
  assert.deepEqual(memo.decisions.map(r=>r.failed),[['TC-01','TC-02'],[],['TC-04']])
  assert.deepEqual(memo.results.map(t=>t.outcome),['passed','passed','passed','passed','pending'])
  assert.ok(r.versions.at(-1).memoBytes<r.versions.at(-1).historyBytes/2)
})

test('A07 別プロセスから日本語と空白を含むパスで引き継ぐ。既存メモは上書きしない',t=>{
  const {project,memo,input}=fixture(t)
  const before=readFileSync(input)
  const make=()=>cli('checkpoint',project,input,memo)
  const result=make()
  assert.equal(result.status,0,result.stderr)
  const pin=JSON.parse(result.stdout).sha256
  assert.equal(pin,activeSample('replay').versions.at(-1).sha256)
  assert.equal(make().status,1)
  const restored=cli('resume',project,input,memo,pin)
  assert.equal(restored.status,0,restored.stderr)
  assert.deepEqual(JSON.parse(restored.stdout),activeSample('checkpoint'))
  assert.equal(cli('resume',project,input,memo).status,1)
  assert.equal(cli('resume',project,input,memo,pin,'--apply').status,1)
  assert.equal(digest(readFileSync(memo)),pin)
  assert.deepEqual(before,readFileSync(input))
})

test('A07 切り詰め・付け替え・他案件・所有者の変更・訂正前の試験や判断の流用を検出',()=>{
  for(const edit of [
    h=>h.revisions.shift(),h=>h.revisions.splice(1,1),h=>h.revisions.reverse(),
    h=>h.revisions[0].reason='旧履歴の編集',h=>h.revisions[1].questions.pop(),
    (h,e)=>e.ledger.plan.project='other',(h,e)=>e.ledger.plan.sprint++,
    (h,e)=>e.ledger.plan.owners[0].owner='dev-2',(h,e)=>e.ledger.plan.baseline='sample-2',
    (h,e)=>e.ledger.attempts.at(-1).results=h.revisions[0].ledger.attempts[0].results,
    (h,e)=>e.ledger.handoff=null,(h,e)=>e.ledger.approved=true,
    (h,e)=>e.questions.push(h.revisions[0].questions[0]),
    (h,e)=>e.ledger=h.revisions[0].ledger,h=>h.sources.push(h.sources[0]),h=>h.sources[0].path='../other'
  ]){
    const history=sample()
    edit(history,history.revisions.at(-1))
    assert.throws(()=>compact(root,history),edit.toString())
  }
})

test('A07 実ファイルの不一致、差分基準の差し替え、旧版の証跡変更、複数リンクを拒否',t=>{
  const {project,input,memo}=fixture(t)
  const source=join(project,'src/member.mjs'),ref=join(project,'tests-1.json')
  const original=readFileSync(source)
  const pin=checkpoint(project,input,memo).sha256
  const changed='export const displayId = raw => "changed"\n'
  writeFileSync(source,changed)
  assert.throws(()=>resume(project,input,memo,pin),/版不一致/)
  const history=sample()
  history.sources[0].sha256=digest(changed)
  assert.throws(()=>compact(project,history),/元の行/)
  writeFileSync(source,original)
  const bytes=readFileSync(ref)
  writeFileSync(ref,'{}')
  assert.throws(()=>resume(project,input,memo,pin),/版不一致/)
  writeFileSync(ref,bytes)
  linkSync(source,join(project,'also.mjs'))
  assert.throws(()=>resume(project,input,memo,pin),/検査対象/)
})

test('A07 古い要約、再作成された指紋、虚偽の承認、規約の変更で再開を止める',t=>{
  const {project,input,memo}=fixture(t)
  const previous=sample()
  previous.revisions.pop()
  const attempts=[
    compact(root,previous),
    saved('checkpoint'),saved('checkpoint-revised'),read(join(base,'evidence/governance-v13/checkpoint.json')),
    {...activeSample('checkpoint'),questions:[]},
    {...activeSample('checkpoint'),prohibitions:[]},
    {...activeSample('checkpoint'),approvalTransferred:true},
    {...activeSample('checkpoint'),mode:'apply'},
    {...activeSample('checkpoint'),release:'0.11.0'},
    {...activeSample('checkpoint'),evidence:null}
  ]
  const current=checkpoint(project,input,memo)
  const bytes=readFileSync(memo)
  for(const forged of attempts){
    const data=encode(forged)
    writeFileSync(memo,data)
    assert.throws(()=>resume(project,input,memo,current.sha256),/指紋/)
    assert.throws(()=>resume(project,input,memo,digest(data)),/要約/)
  }
  writeFileSync(memo,bytes)
  writeFileSync(input,encode(previous))
  assert.throws(()=>resume(project,input,memo,current.sha256),/要約/)
  writeFileSync(input,encode(sample()))
  const policies=join(project,'.ai-se/policies')
  mkdirSync(policies,{recursive:true})
  writeFileSync(join(policies,'project.json'),JSON.stringify({parallel:'off'}))
  assert.throws(()=>resume(project,input,memo,current.sha256),/要約/)
})

test('A07 訂正時に前版の必須回帰と未処理の競合を保持する',()=>{
  const timeline=sample()
  const latest=timeline.revisions.at(-1).ledger
  const first=timeline.revisions[0]
  first.ledger.conflicts=['業務責任者に照会中']
  timeline.revisions[1].prior=revisionId(first)
  timeline.revisions[2].prior=revisionId(timeline.revisions[1])
  assert.deepEqual(compact(root,timeline).conflicts,['業務責任者に照会中'])
  // Use a well-formed earlier ledger as a later draft, without all mandatory tests.
  const reversed=sample()
  reversed.revisions=[{...timeline.revisions.at(-1),prior:null,ledger:latest},first]
  first.prior=revisionId(reversed.revisions[0])
  assert.throws(()=>compact(root,reversed),/必須試験/)
})

test('A07 3担当の要約だけからの読解を再集計。人間審査と操作許可に転用しない',async()=>{
  const {transferStudy,assessTransfer}=await import('../tools/transfer-study.mjs')
  const result=transferStudy()
  assert.deepEqual(result,saved('transfer'))
  assert.equal(result.matching,3)
  assert.equal(result.humanAcceptance,'pending')
  for(const k of Object.keys(saved('answer-1'))){
    const copy=saved('answer-1')
    delete copy[k]
    assert.deepEqual(assessTransfer(copy).different,[k])
  }
  assert.deepEqual(assessTransfer({...saved('answer-1'),approved:true}).extra,['approved'])
  assert.deepEqual(assessTransfer({...saved('answer-1'),pending:[]}).different,['pending'])
})

test('A04 Codex CLI で15本の検出を3回記録。Hook有効化と区別する',()=>{
  const d=activeSample('discovery')
  assert.equal(d.release,release)
  for(const k of ['hook','policy'])assert.equal(d[k+'Runtime'],digest(readFileSync(join(base,'src',k+'.mjs'))))
  assert.equal(d.trials.length,3)
  for(const r of d.trials){
    assert.deepEqual(r.skills,Object.keys(read(join(base,'evidence/sprint-assurance.json')).versions.skills).sort())
    assert.ok(r.discoveryOk&&r.complete&&r.hookDefinitionsMatch&&r.configured===false)
  }
})

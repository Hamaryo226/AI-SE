import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {prepareRoleContracts,roleContracts} from '../src/role-contracts.mjs'

const {plan,check,gaps}=prepareRoleContracts()
const result=roleContracts()
const old=read(join(base,'evidence/sprint-assurance.json'))
const roles=Object.keys(plan.actors)
const all=Object.entries(plan.handoffs)
function reject(change,id,reason){
  const trial=structuredClone(plan)
  change(trial)
  const hit=check(trial)
  assert.equal(hit.status,'held',id)
  assert.equal(hit.id,id)
  assert.equal(hit.reason,reason,id)
}

test('原本24件、26成果の出所と宛先を照合し、設計未承認の3件を保留する',()=>{
  assert.deepEqual(roles.map(name=>'ai-se-'+name+'.md'),readdirSync(join(base,'roles')).sort())
  assert.equal(roles.length,24)
  assert.equal(all.length,26)
  assert.equal(result.normal.recipients,43)
  assert.equal(gaps.length,21)
  assert.equal(result.baseline.missingRecipients,26)
  assert.equal(old.outputs.design.approved,false)
  assert.deepEqual(plan.handoffs.design.deferred,['database','api','infrastructure'])
  assert.deepEqual(Object.keys(plan.handoffs.design.deliveries),['人間・設計'])
  assert.deepEqual(gaps.find(g=>g.id==='renewal').missing,['reviewer'])
  assert.deepEqual(gaps.find(g=>g.id==='scope').missing,['人間・案件','pmo'])
  const previous=structuredClone(plan)
  for(const {id,missing} of gaps)for(const to of missing)delete previous.handoffs[id].deliveries[to]
  assert.equal(check(previous).reason,'RECIPIENT')
  for(const [id,c] of all){
    assert.equal(c.source,digest(JSON.stringify(old.outputs[id])))
    for(const [source,hash] of Object.entries(c.inputs))assert.equal(hash,plan.handoffs[source].source)
  }
  assert.deepEqual(check(plan),result.normal)
})

test('各役割で操作の逸脱、別版の混在、必須の受け手と成果の欠落を保留',()=>{
  for(const [id,c] of all){
    for(const action of ['外部送信','追加導入','承認代行','本番変更']){
      reject(p=>p.handoffs[id].operation=action,id,'PERMISSION')
    }
    reject(p=>p.handoffs[id].role='human',id,'ASSIGNMENT')
    reject(p=>p.handoffs[id].source='別版',id,'REVISION')
    for(const [to,fields] of Object.entries(c.deliveries)){
      reject(p=>delete p.handoffs[id].deliveries[to],id,'RECIPIENT')
      const field=Object.keys(fields)[0]
      assert.ok(field)
      reject(p=>delete p.handoffs[id].deliveries[to][field],id,'FIELDS')
      reject(p=>p.handoffs[id].deliveries[to][field]='誤記',id,'CONTENT')
    }
  }
  reject(p=>p.handoffs.design.deliveries.api={approved:true},'design','RECIPIENT')
  reject(p=>p.handoffs.draft.deliveries['delivery-check'].files.reverse(),'draft','CONTENT')
  reject(p=>p.handoffs.evaluation.deliveries['skill-maintainer'].answerKey=[], 'evaluation','FIELDS')
})

test('担当の交代は可能。実装・文書・候補作成を兼ねた評価や独立レビューは不可',()=>{
  for(const [reviewer,others] of Object.entries({
    reviewer:['backend','frontend','api'],'test-designer':['backend','frontend'],
    security:['frontend'],qa:['reviewer'],
    'delivery-check':['writer'],'skill-evaluator':['skill-designer','skill-maintainer']
  })){
    for(const author of others)reject(p=>p.actors[reviewer]=p.actors[author],reviewer,'SELF_REVIEW')
  }
  const switched=structuredClone(plan)
  switched.actors.reviewer=99
  assert.equal(check(switched).status,'passed')
  assert.notEqual(check(switched).sha256,result.normal.sha256)
  reject(p=>p.actors.reviewer='99','actors','IDENTITY')
  reject(p=>delete p.actors.writer,'plan','ROSTER')
  for(const id of ['screen','renewal']){
    const {reviewer,qa}=plan.handoffs[id].deliveries
    assert.ok(qa.result)
    assert.ok(!Object.hasOwn(reviewer,'result'))
    const {file,sha256,pointer,observedSha256}=reviewer.observation
    assert.equal(digest(readFileSync(join(base,file))),sha256)
    const observed=read(join(base,file)).steps[id==='renewal'?3:7]
    assert.equal(pointer,'/steps/'+observed.sprint)
    assert.equal(digest(JSON.stringify(observed.checked)),observedSha256)
    reject(p=>delete p.handoffs[id].deliveries.reviewer.observation,id,'FIELDS')
    assert.deepEqual(reviewer.changes,qa.changes)
  }
})

test('受け手側で旧番号、再送、請求、明細、復旧条件、未検証範囲を突合する',()=>{
  const h=plan.handoffs
  const {input,first,replay,conflict}=h.contract.deliveries.qa
  const {register,comparison,stop}=h.migration.deliveries.sre
  const matches=register.filter(r=>r.tenant===first.tenant&&r.legacyId===input.slice(0,8))
  assert.equal(matches.length,1)
  assert.equal(matches[0].memberId,first.memberId)
  assert.equal(Number(input.slice(8)),first.feeYen)
  assert.deepEqual([replay,conflict],['重複排除','拒否'])
  assert.deepEqual(comparison.match.changes,[])
  assert.equal(comparison.match.after,register.length)
  assert.ok(stop.includes('切替後の更新'))
  const bill=h.billing.deliveries.qa
  assert.equal(bill.old,1005)
  assert.equal(bill.expected,905)
  assert.equal(bill.paid.reduce((a,b)=>a+b),bill.expected)
  assert.equal(h.agreement.deliveries['人間・受入'].unmapped,h.impact.deliveries.qa.unregistered)
  assert.equal(h.release.deliveries['人間・リリース'].restore,comparison.restored)
  assert.equal(h.release.deliveries['人間・リリース'].decision,'hold')
  assert.equal(h.coverage.deliveries.pm.denominator,11)
  assert.equal(h.coverage.deliveries.pm.unverified.length,11)
  assert.equal(h.evaluation.deliveries['人間・採用'].triggerRate,null)
  assert.equal(result.product,'not-assessed')
  assert.equal(result.humanAcceptance,'not-assessed')
  assert.equal(result.independentReview,'not-assessed')
  assert.equal(result.publicationApproved,false)
})

test('全題の次担当、訂正、未達、試験と証跡を元台帳に照合し、別題の混入を検出',()=>{
  assert.equal(Object.keys(plan.resume).length,11)
  for(const s of old.sprints){
    const t=plan.resume[s.story]
    assert.ok(t.owners.length)
    assert.equal(t.test,s.test)
    assert.equal(t.next,s.next)
    assert.equal(t.correction,s.correction)
    assert.equal(t.open,s.unverified)
    assert.equal(t.evidence.observedSha256,s.observed)
    assert.equal(t.evidence.pointer,s.evidence)
    assert.equal(t.humanAcceptance,'not-assessed')
    assert.equal(t.independentReview,'not-assessed')
    reject(p=>p.resume[s.story].owners=[],s.story,'RESUME')
    reject(p=>p.resume[s.story].test=old.sprints[(s.sprint+1)%11].test,s.story,'RESUME')
    reject(p=>delete p.resume[s.story].decision,s.story,'RESUME_FIELDS')
  }
})

test('未定義の追加操作、壊れた入力、空の台帳、試験の架空追加を拒否',()=>{
  for(const input of [null,[],{},false,{...plan,resume:{}},{...plan,approved:true}])assert.equal(check(input).status,'held')
  reject(p=>p.handoffs.delivery=null,'delivery','ASSIGNMENT')
  reject(p=>p.handoffs.renewal.deliveries.qa=null,'renewal','FIELDS')
  reject(p=>p.handoffs.coverage.deliveries.pm.modelTests.push('追加'),'coverage','CONTENT')
  reject(p=>p.resume['LAB-US-10'].humanAcceptance='passed','LAB-US-10','RESUME')
})

test('別ディレクトリから16異常と復帰を再現し、保存記録とバイト単位で一致',()=>{
  assert.equal(result.trials.length,16)
  assert.ok(result.trials.every(t=>t.detected.status==='held'&&t.retest==='passed'))
  const run=spawnSync(process.execPath,[join(base,'tools/role-contracts.mjs')],{cwd:join(base,'test'),encoding:'utf8'})
  assert.equal(run.status,0,run.stderr)
  assert.equal(run.stdout,readFileSync(join(base,'evidence/role-contracts.json'),'utf8'))
  assert.deepEqual(JSON.parse(run.stdout),result)
})

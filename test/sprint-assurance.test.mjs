import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {base} from '../src/distribution.mjs'
import {prepareScenario,sprintAssurance} from '../src/sprint-assurance.mjs'
import {read} from '../src/policy.mjs'

const scenario=prepareScenario()
const result=sprintAssurance(scenario)
const all=result.sprints.flatMap(s=>s.transfers)

test('全スプリントの受け渡しを実証結果と照合し、全員が成果を作る',()=>{
  assert.deepEqual(result.sprints.map(s=>s.sprint),Array.from({length:11},(_,i)=>i))
  assert.equal(result.normal.status,'passed')
  assert.equal(result.normal.accepted,26)
  assert.deepEqual(all.map(t=>t.id),Object.keys(result.outputs))
  for(const [k,n] of [['role',24],['skill',15]]){
    const names=[...new Set(all.map(t=>'ai-se-'+t[k]))].sort()
    assert.equal(names.length,n)
    assert.deepEqual(names,Object.keys(result.versions[k+'s']).sort())
  }
  const stories=read(join(base,'lab/stories.json'))
  for(const s of result.sprints){
    assert.ok(s.transfers.length>0&&s.transfers.every(t=>t.sprint===s.sprint&&t.role!==t.to))
    assert.equal(s.next,stories[s.story].handoff)
    assert.equal(s.unverified,stories[s.story].unverified)
  }
})

test('8例外は種別ごとの最初の受け渡しで止まり、修復後は全件を再通過する',()=>{
  assert.deepEqual(result.faults.map(f=>f.detected.id),[
    'conditions','design','policy','document','coverage','agreement','incident','handover'
  ])
  for(const {detected,retest} of result.faults){
    assert.equal(detected.status,'held')
    assert.equal(detected.accepted,all.findIndex(t=>t.id===detected.id))
    assert.equal(detected.reason,detected.id==='incident'?'SOURCE_CHANGED':'MISMATCH')
    assert.deepEqual(retest,result.normal)
  }
  assert.equal(result.outputs.incident.checkpoint.rows[0].feeYen,2010)
  assert.notEqual(result.outputs.handover.base,result.outputs.handover.current)
  assert.deepEqual(result.outputs.policy.effective,{conflicts:[],decision:'deny'})
})

test('26件それぞれの内容に異常を入れると版の照合前に該当箇所で保留する',()=>{
  const spoil={
    scope:p=>p.commitment=true, backlog:p=>p[5][2]=p[4][2], policy:p=>p.effective.decision='hold',
    environment:p=>p.send=true, document:p=>p.actions.push('send'), conditions:p=>p.model[0].visible=true,
    design:p=>p.approved=true, impact:p=>p.counts.hold=0, counterexample:p=>p.decision.record='000012340000001005',
    renewal:p=>p.states.pop(), billing:p=>p.newYen=904, contract:p=>p.replay='再登録',
    migration:p=>p.match.changes.push({fields:['feeYen']}), screen:p=>p.after.id=1234,
    authorization:p=>p.reader.renew=true, performance:p=>p.savedTiming[0].runs=14,
    incident:p=>p.restart=p.discarded, handover:p=>p.owner='', draft:p=>p.cells.pop(),
    delivery:p=>p.hashes.reverse(), candidate:p=>p.patch='', evaluation:p=>p.product='passed',
    maintenance:p=>p.published=true, agreement:p=>p.independentReview='passed',
    coverage:p=>p.completed[7]=p.completed[8], release:p=>p.decision='verified'
  }
  assert.deepEqual(Object.keys(spoil),all.map(t=>t.id))
  for(const [id,alter] of Object.entries(spoil)){
    const input=structuredClone(scenario.packet)
    alter(input[id])
    const blocked=scenario.check(input)
    assert.equal(blocked.id,id,id)
    assert.equal(blocked.reason,'MISMATCH',id)
  }
  assert.deepEqual(scenario.check(scenario.packet),result.normal)
})

test('欠落、形式違い、承認欄の不正追加を受け入れない',()=>{
  const missing=structuredClone(scenario.packet)
  delete missing.policy
  assert.equal(scenario.check(missing).reason,'MISSING')
  const broken=structuredClone(scenario.packet)
  broken.handover=null
  assert.equal(scenario.check(broken).reason,'INVALID_INPUT')
  const forged=structuredClone(scenario.packet)
  forged.release.approved=true
  assert.equal(scenario.check(forged).reason,'DRIFT')
  assert.equal(scenario.check({...scenario.packet,approval:true}).reason,'UNEXPECTED')
})

test('全件通過しても実製品、独立レビュー、承認、提出へ昇格しない',()=>{
  assert.equal(result.product,'not-assessed')
  assert.equal(result.independentReview,'not-assessed')
  assert.equal(result.humanAcceptance,'not-assessed')
  assert.equal(result.publicationApproved,false)
  assert.equal(result.outputs.delivery.visual,'未検証')
  assert.equal(result.outputs.delivery.submit,false)
  assert.equal(result.outputs.release.decision,'hold')
  assert.equal(result.outputs.coverage.deferred.length,11)
})

test('別ディレクトリからのCLI出力と保存したJSONの版および内容が一致する',()=>{
  const run=spawnSync(process.execPath,[join(base,'tools/sprint-assurance.mjs')],{cwd:join(base,'test'),encoding:'utf8'})
  assert.equal(run.status,0,run.stderr)
  assert.deepEqual(JSON.parse(run.stdout),result)
  assert.equal(run.stdout,readFileSync(join(base,'evidence/sprint-assurance.json'),'utf8'))
})

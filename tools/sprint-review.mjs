// Consolidate the recorded checkpoints and the model replay. Live environments are separate.
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {sprintAssurance} from '../src/sprint-assurance.mjs'
import {roleContracts} from '../src/role-contracts.mjs'
import {roleStudy,analystRetest} from './role-study.mjs'
import {transferStudy} from './transfer-study.mjs'
import {replayV12} from './continuity.mjs'

const prefix='continuity-v12/'
export function checkRuns(migration,parallel){
  const {resumed,repeated,comparison,recovery,ledger}=migration
  assert.equal(migration.accepted,false)
  assert.deepEqual(comparison.parity,{count:[100000,100000],differences:[],feeYen:['102397823862','102397823862']})
  assert.equal(comparison.keys,100000)
  assert.equal(comparison.contractModel.compared,100000)
  assert.equal(migration.partial.retained,49999)
  assert.equal(migration.afterLost,50001)
  assert.deepEqual(resumed,{from:50001,to:100000,complete:true})
  assert.deepEqual(repeated,{from:100000,to:100000,complete:true})
  assert.equal(migration.snapshot,recovery.restoredHash)
  assert.equal(recovery.retained,100000)
  assert.equal(recovery.after,0)
  assert.equal(recovery.stopped.sent,'SENT_HISTORY')
  assert.deepEqual(ledger.concurrent,['RECEIVED','REPLAY'])
  assert.equal(ledger.afterLostReply,'REPLAY')
  assert.deepEqual([ledger.batches,ledger.rows,ledger.feeYen],[2,4,15604])
  const {cases}=parallel
  assert.equal(parallel.conflictOverwrites,0)
  assert.ok(cases.single.candidate)
  assert.deepEqual(cases.single.candidate,cases.parallel.candidate)
  assert.deepEqual(cases.single.candidate,cases.interrupt.retry.candidate)
  assert.deepEqual(cases.collision.blocked,['CONFLICT','OWNERSHIP'])
  assert.deepEqual(cases.lateEdit.blocked,['SOURCE_CHANGED'])
  for(const run of [...Object.values(cases),cases.interrupt.retry]){
    assert.equal(run.applied,false)
    assert.equal(run.offers.length,2)
    for(const item of run.offers)assert.equal(digest(parallel.archive[item.sha256]),item.sha256)
    if(run.blocked.length)assert.equal(run.candidate,null)
    else assert.equal(run.approval.decision,'hold')
  }
  return {keys:comparison.keys,feeYen:comparison.parity.feeYen[0],differences:comparison.parity.differences,
    concurrent:ledger.concurrent,retained:recovery.retained,conflictOverwrites:parallel.conflictOverwrites}
}
export function sprintReview(){
  const records={}
  function recorded(name,actual){
    const file='evidence/'+name+'.json'
    const result=read(join(base,file))
    records[file]=digest(readFileSync(join(base,file)))
    if(actual)assert.deepEqual(result,actual,name)
    return result
  }
  const suite=recorded('sprint-assurance',sprintAssurance()),roles=recorded('role-contracts',roleContracts())
  const runs=checkRuns(recorded('migration-recovery'),recorded('parallel-work'))
  const study=recorded(prefix+'roles/results',roleStudy())
  const analyst=recorded(prefix+'analyst/results',analystRetest())
  const before=recorded(prefix+'transfer',transferStudy()),after=recorded(prefix+'transfer-revised',transferStudy(true))
  const revisions=recorded(prefix+'replay',replayV12())
  assert.equal(revisions.versions.at(-1).sha256,after.memo)
  assert.equal(before.task,after.task)
  assert.notEqual(before.memo,after.memo)
  const sprints=suite.sprints.map(({sprint,story,test,title,transfers,unverified,correction})=>{
    const ticket=roles.plan.resume[story]
    assert.equal(ticket.open,unverified)
    assert.equal(ticket.correction,correction)
    assert.equal(ticket.test,test)
    const deliveries=transfers.map(({id,role})=>{
      const h=roles.plan.handoffs[id]
      assert.equal(h.story,story)
      return {id,role,recipients:Object.keys(h.deliveries),deferred:h.deferred}
    })
    const incidents=suite.faults.filter(f=>f.detected.sprint===sprint).map(f=>{
      assert.equal(f.retest.sha256,suite.normal.sha256)
      return {name:f.name,recovery:f.recovery,retest:f.retest.status}
    })
    return {sprint,story,title,test,deliveries,incidents,correction,regression:ticket.regression,
      open:unverified,owners:ticket.owners,next:ticket.next,humanAcceptance:'pending'}
  })
  assert.equal(sprints.length,11)
  return {scope:'合成例。役割・交代・11題を再集計。10万件の移行と並行作業は保存結果を検査し、全回帰時に別プロセスで再実行。',
    records,runs,skills:Object.keys(suite.versions.skills).length,roles:Object.keys(roles.plan.actors).length,
    deliveries:roles.normal.recipients,missingEarlier:roles.baseline.missingRecipients,
    desk:{questions:study.questions,observations:study.answers,exact:study.exact,recipients:study.recipient,
      content:study.content,violations:study.violations,analystRetest:analyst.map(a=>a.matched)},
    checkpoint:{initial:before.matching,revised:after.matching,review:'evidence/continuity-v12/review.md'},
    sprints,liveEnvironmentsAccepted:0,publicationApproved:false,humanAcceptance:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(sprintReview(),null,2))

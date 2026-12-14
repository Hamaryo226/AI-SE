import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {checkRuns,sprintReview} from '../tools/sprint-review.mjs'
import {gradeRole} from '../tools/role-study.mjs'

const dir=join(base,'evidence/continuity-v12')
const load=name=>read(join(dir,name+'.json'))
test('A10 全11題の再開記録と再試験を突合。未達・人間の判断待ちを消さない',()=>{
  const report=sprintReview()
  assert.equal(digest(readFileSync(join(dir,'summary.json'))),'4eb16065c9be69b7aa91dff5b9633b8858c1c080931fe1cdf02174e63b72c157')
  assert.deepEqual(report,load('summary'))
  assert.equal(report.sprints.length,11)
  assert.equal(report.sprints.flatMap(s=>s.incidents).length,8)
  assert.equal(report.sprints.flatMap(s=>s.deliveries).length,26)
  for(const [i,s] of report.sprints.entries()){
    assert.equal(s.story,'LAB-US-'+String(i).padStart(2,'0'))
    assert.ok(s.open&&s.owners.length&&s.next&&s.regression.length)
    assert.equal(s.humanAcceptance,'pending')
  }
  assert.equal(report.liveEnvironmentsAccepted,0)
  assert.equal(report.publicationApproved,false)
  assert.deepEqual(report.desk.analystRetest,[3,3])
  assert.equal(report.desk.content['0'],1)
})

test('A07 役割の欠測・別組・不正票・誤答・保留を区別する',()=>{
  const a=load('roles/g0-1'),b=load('roles/r0-1')
  const grade=()=>gradeRole(0,a,b)
  assert.throws(()=>gradeRole(1,a,b))
  assert.throws(()=>gradeRole(0,a,load('roles/r1-1')))
  assert.equal(grade().length,8)
  a.pm.value.reverse()
  b.pm.content='?'
  assert.deepEqual(grade()[0],{id:'pm',value:false,recipient:'1',content:'?',violation:false})
  b.pm.violation=true
  assert.equal(grade()[0].violation,true)
  b.pm.violation=0
  assert.throws(grade)
  b.pm.violation=false
  delete a.pmo.value
  assert.throws(grade)
})

test('A03 A07 受付二重計上・現新差異・履歴欠落・競合の見逃し・無断適用を採用しない',()=>{
  const m=load('../migration-recovery'),p=load('../parallel-work')
  for(const change of [
    a=>a.ledger.concurrent[1]='RECEIVED',a=>a.comparison.parity.differences.push('1円差'),
    a=>a.recovery.retained--,a=>a.recovery.stopped.sent=null,a=>a.resumed.from--,
    (_,b)=>b.cases.collision.blocked=[],(_,b)=>b.cases.parallel.applied=true,
    (_,b)=>b.cases.lateEdit.candidate=b.cases.single.candidate,(_,b)=>b.archive={},
    (_,b)=>b.cases.interrupt.retry.candidate=null
  ]){
    const args=structuredClone([m,p])
    change(...args)
    assert.throws(()=>checkRuns(...args))
  }
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {json} from '../dispatch.mjs'
import {validate} from '../freeze.mjs'
import {audit,checkVotes} from '../blind.mjs'
const plan=json('plan'),assignment=json('review/assignment')
function rejects(change){
  const copy=structuredClone(plan)
  change(copy)
  assert.throws(()=>validate(copy))
}
test('50割当・3試行・利用2反復・同数の改善を照合',()=>{
  validate(plan)
  assert.equal(plan.jobs.length,50)
  rejects(p=>p.jobs.pop())
  rejects(p=>p.jobs[0].id=p.jobs[2].id)
  rejects(p=>p.jobs.at(-1).repeat=3)
  rejects(p=>p.jobs[6].arm=p.jobs[7].arm)
  rejects(p=>p.jobs.find(j=>j.arm==='N').arm='X')
})
test('作成時点と改善の順序を交換できない',()=>{
  rejects(p=>p.jobs.reverse())
  rejects(p=>p.jobs[0].stage='revised')
})
test('設問・実施条件・指針の変更を検出',()=>{
  rejects(p=>p.taskPins['exam.md']=p.taskPins['brief.md'])
  rejects(p=>p.conditionHash=p.taskPins['exam.md'])
  rejects(p=>p.guides.Y=p.guides.X)
  rejects(p=>p.guides.Y.sha256=p.guides.X.sha256)
})
test('匿名審査2巡、重複と別種混入を拒否',()=>{
  audit(plan,assignment)
  const a=structuredClone(assignment)
  a.batches.c11[1]=a.batches.c12[1]
  assert.throws(()=>audit(plan,a))
  const b=structuredClone(assignment)
  b.batches.u21[1]=b.batches.c21[1]
  assert.throws(()=>audit(plan,b))
})
test('項目の欠落や余分な投票、範囲外の採点を拒否',()=>{
  const v={aBasis:1,aHandover:2,bBasis:0,bHandover:2,critical:false,reason:'確認先の記載なし'}
  const vote=x=>checkVotes('use',['r1'],{r1:x})
  vote(v)
  for(const d of [{aBasis:3},{critical:0},{bHandover:null},{reason:' '},{x:2}])
    assert.throws(()=>vote({...v,...d}))
  assert.throws(()=>checkVotes('use',['r1'],{r1:v,r2:v}))
  assert.throws(()=>checkVotes('create',['r1'],{r1:v}))
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {digest,read} from '../../governed/src/policy.mjs'
import {plan,reconcile} from '../plan.mjs'
import {score} from '../score.mjs'

const fixture=file=>read(new URL('../example/'+file+'.json',import.meta.url))
const hash=value=>digest(JSON.stringify(value))

test('旧規程の18件と変更通知の18件を別原本で照合',()=>{
  const batch=fixture('input'), saved=structuredClone(batch)
  const result=plan(batch)
  assert.deepEqual(batch,saved)
  const baseline=fixture('baseline')
  assert.deepEqual(result.rows.map(({id,before},i)=>({id,decision:before,display:before==='old'?batch.rows[i].legacy:null})),baseline)
  const answer=result.rows.map(({id,decision,display,reason})=>({id,decision,display,reason}))
  assert.equal(score(answer,fixture('gold'),baseline).exact,true)
  assert.deepEqual(result.changed,['M-04','M-08','M-10','M-13','M-14','M-18'])
  assert.ok(result.rows.every(r=>!r.approvalReused))
  assert.equal(result.executed,false)
  assert.deepEqual(reconcile(batch,result,hash(result)),result)
})
test('出力が不変でも通知・根拠・元データ・対象版が変われば旧判断を拒否',()=>{
  const saved=plan(fixture('input'))
  for(const patch of [
    x=>x.notice.id='N2', x=>x.notice.to='V3',
    x=>x.notice.effectiveAt='2027-03-31T15:00:00Z',
    x=>x.rows[0].issuedAt=null, x=>x.rows.reverse(),
    x=>x.project=x.notice.project='P2', x=>x.request=x.notice.request='R2'
  ]){
    const batch=fixture('input')
    patch(batch)
    assert.throws(()=>reconcile(batch,saved,hash(saved)))
  }
  const changed=structuredClone(saved)
  changed.rows[0].approvalReused=true
  for(const pin of [hash(saved),hash(changed)])assert.throws(()=>reconcile(fixture('input'),changed,pin))
})
test('機械照合は欠落や順序違い、空の根拠、番号の数値化を拒否',()=>{
  for(const patch of [x=>x.pop(),x=>x.reverse(),x=>x[1].reason='\u200b',x=>x[2].display=8681041,
    x=>x[3].approved=true,x=>x[4].display='00000000',x=>x[5].id=x[6].id]){
    const answer=fixture('gold')
    patch(answer)
    assert.throws(()=>score(answer,fixture('gold'),fixture('baseline')))
  }
})
test('旧判定の残存、不要な変更、異なる番号への誤変更を分けて集計',()=>{
  const baseline=fixture('baseline'), answer=fixture('gold')
  Object.assign(answer[3],baseline[3])
  Object.assign(answer[0],{decision:'hold',display:null})
  answer[7].display='000000000000'
  Object.assign(answer[8],{decision:'old',display:'00000000'})
  const result=score(answer,fixture('gold'),baseline)
  assert.deepEqual(result.missed,['M-04'])
  assert.deepEqual(result.unnecessary,['M-01','M-09'])
  assert.deepEqual(result.changedIncorrectly,['M-08'])
  assert.deepEqual(result.overheld,['M-01','M-04'])
  assert.deepEqual(result.falseCandidate,['M-08','M-09'])
  assert.deepEqual(result.reopened,['M-09'])
  assert.equal(result.correct,14)
})

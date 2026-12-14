import test from 'node:test'
import assert from 'node:assert/strict'
import {read} from '../../preview/src/policy.mjs'
import {inputs,assess,report} from '../study.mjs'

const {blind,key}=inputs()
const ids=Object.values(blind).flatMap(a=>Object.keys(a))
const judge=()=>Object.fromEntries(ids.map(id=>[id,{reasoning:'ok',handoff:'ok',why:'採点器の試験用'}]))

test('試験担当が見た3回答の来歴と審査結果を再集計し、実機試験には加算しない',()=>{
  const result=report()
  assert.deepEqual(result,read(new URL('../evidence/results.json',import.meta.url)))
  assert.equal(result.productsTested,0)
  assert.equal(result.acceptance,'pending')
  assert.equal(Object.values(result.roles).reduce((n,x)=>n+x,0),24)
  assert.equal(Object.values(result.trials).reduce((n,x)=>n+x,0),72)
})

test('値が正しくても理由・受け手の誤り、保留、不一致を集約時に残す',()=>{
  const r1=judge(),r2=judge()
  r2[ids[1]].reasoning='hold'
  r1[ids[2]].handoff='fail'
  r2[ids[4]].handoff='hold'
  const result=assess(blind,key,[r1,r2])
  assert.equal(result.items[0].result,'fail')
  assert.equal(result.items[1].result,'hold')
  assert.equal(result.disagreements,3)
  assert.equal(result.exactValues,72)
  const modified=structuredClone(key)
  modified[result.items[2].role].value=['OTHER']
  const mismatch=assess(blind,modified,[r1,r2])
  assert.equal(mismatch.exactValues,69)
  assert.equal(mismatch.items[2].result,'fail')
})

test('回答差替え・審査欠測・余分な審査・異なる判定区分・理由の省略を拒否',()=>{
  const changed=structuredClone(blind)
  Object.values(changed)[0][ids[0]].note='差し替え'
  assert.throws(()=>assess(changed,key,[judge(),judge()]))
  assert.throws(()=>assess(blind,key,[judge()]))
  for(const modify of [
    r=>delete r[ids[0]],r=>r.unknown=r[ids[0]],r=>r[ids[0]].reasoning=true,
    r=>r[ids[0]].why=' ',r=>r[ids[0]].score=1
  ]){
    const row=judge()
    modify(row)
    assert.throws(()=>assess(blind,key,[row,judge()]))
  }
})

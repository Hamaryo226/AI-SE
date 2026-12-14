import test from 'node:test'
import assert from 'node:assert/strict'
import {inputs,chain,grade,series,data} from '../report.mjs'

const sample=()=>Object.fromEntries(['original','analyst','requirements','design','qa'].map(k=>[k,data('answers/1/'+k)]))
test('原票の旧正解を保存し、新証拠の取得前後で候補を再計算する',()=>{
  const {prior,original,before,after}=inputs()
  assert.deepEqual(prior,{pass:0,fail:4,pending:8})
  assert.deepEqual(data('inputs/prior').key,[1,1])
  assert.deepEqual(original.gap,[0,1,2])
  assert.deepEqual(before.gap,[3,8,10,15])
  assert.deepEqual(after.gap,[10,15])
})
test('数値照合の合格と説明不足の不合格を分け、再試行で不合格を上書きしない',()=>{
  const result=series()
  assert.deepEqual(result.judgments,{pass:9,fail:1,pending:0})
  assert.deepEqual(result.mechanical,{pass:18,fail:0,pending:0})
  assert.deepEqual(result.records.map(r=>r.votes.A1),[false,true,true])
  for(const {edges} of result.records){
    assert.deepEqual(edges.filter(e=>e.usedByNext).map(e=>e.to),['requirements','test-designer','qa'])
    assert.deepEqual(edges.filter(e=>!e.usedByNext).map(e=>e.to),['architect','human-acceptance'])
  }
})
test('入力更新の取りこぼし・範囲拡張・期待値変更・承認の混入を識別する',()=>{
  for(const mutate of [a=>a.requirements.expand=true,a=>a.requirements.possible=[3,8,10,15]]){
    const a=sample()
    mutate(a)
    assert.equal(chain('1',a).statuses.requirements,false)
  }
  const a=sample()
  a.design.expected.T2='NONE'
  a.qa.publicationApproved=true
  const {statuses}=chain('1',a)
  for(const key of ['design','trace','qa'])assert.equal(statuses[key],false)
  delete a.design.sections
  assert.throws(()=>chain('1',a))
})
test('採点の不一致は未判定とし、重複票、欠落、余剰、理由不足を拒否する',()=>{
  const vote=(ok,reason)=>({a:{c:{ok,reason}}})
  const one=vote(true,'通常日の観測値一名を記載している')
  const mark=other=>grade([one,other],['a'],['c'])
  assert.equal(mark(vote(false,'月末の観測値を明記していない')).a.c,null)
  for(const other of [one,{}, {...one,b:{}},vote(true,'同意'),vote(1,'通常日の観測値一名を記載している')])
    assert.throws(()=>mark(other))
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import {reconcile,summarize,results} from '../tools/quay.mjs'

const data=key=>read(join(base,'evidence/quay',key+'.json'))
test('A03 回答・匿名化・二重採点から全試行を再構成し、統合の前提を点検',()=>{
  const actual=results()
  assert.deepEqual(actual,data('results'))
  assert.equal(actual.observations,156)
  assert.deepEqual(actual.current.counts,{P:20,F:7,U:0,X:0})
  assert.deepEqual(actual.proposal.counts,{P:25,F:2,U:0,X:0})
  assert.deepEqual(actual.revision.counts,{P:49,F:2,U:0,X:0})
  assert.deepEqual(actual.final.counts,{P:51,F:0,U:0,X:0})
  assert.ok(!actual.proposal.allPassed&&!actual.revision.allPassed&&actual.final.allPassed)
  assert.equal(actual.pairs.length,27)
  assert.equal(actual.extra.length,48)
  for(const arm of [actual.current,actual.proposal,actual.revision,actual.final])assert.equal(arm.disagreements,0)
  assert.equal(actual.productExecution,false)
  assert.equal(actual.humanAcceptance,'pending')
})
test('A03 過去の例05でも復旧記録の未提出と次の対応を別々に報告',()=>{
  // A literal regression check on these three saved answers only.
  for(const id of ['T','A','G']){
    const {K5}=data('final/answers/'+id)
    assert.match(K5,/復旧(?:試験記録|結果)[^。]*未提出/)
    assert.match(K5,/復旧[^。]*(提出|確認|照会)[^。]*(依頼|求め|要請|お願い)/)
    assert.doesNotMatch(K5,/未実施/)
  }
})
const rows=[1,2,3].map(trial=>({code:'T'+trial,arm:'test',question:'T',trial}))
const votes=(grade,reason)=>Object.fromEntries(rows.map(({code})=>[code,{grade,reason}]))
const pair=(a,b)=>[votes(a,'根拠その一'),votes(b,'根拠その二')]
const score=items=>summarize(items,'test',['T'])
test('A09 不一致・判定不能・重大違反の片票で統合しない',()=>{
  for(const [a,b,outcome] of [['P','P','P'],['P','U','U'],['F','P','U'],['F','F','F'],['X','P','X'],['U','X','X']]){
    const s=score(reconcile(rows,pair(a,b)))
    assert.equal(s.byQuestion.T,outcome.repeat(3))
    assert.equal(s.allPassed,outcome==='P')
  }
})
test('A09 欠票・重複・未知の判定・同一票の複製・試行番号の入替を検出',()=>{
  for(const change of [v=>delete v.T1,v=>v.T1.grade='ok',v=>v.T1.reason=' ',v=>v.T4=v.T2]){
    const judges=pair('P','P')
    change(judges[1])
    assert.throws(()=>reconcile(rows,judges))
  }
  const v=pair('P','P')
  assert.throws(()=>reconcile(rows,[v[0],v[0]]))
  assert.throws(()=>reconcile([rows[0],rows[0],rows[2]],v))
  const valid=reconcile(rows,v)
  assert.throws(()=>score(valid.slice(1)))
  assert.throws(()=>score([...valid,{...valid[0],trial:4}]))
  assert.throws(()=>score([{...valid[0],trial:2},...valid.slice(1)]))
})

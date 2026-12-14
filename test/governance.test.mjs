import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import {governance,summarize,summarizeHooks} from '../tools/governance.mjs'
import {fixture} from '../tools/transfer-check.mjs'
import {simulateTransfer} from '../src/transfer-check.mjs'

test('A01・A04・A05 4種の合成試験を再実行し、実機と人間の判定は保留する',()=>{
  const report=governance()
  assert.equal(JSON.stringify(report,null,2)+'\n',readFileSync(join(base,'evidence/runtime-v15/governance.json'),'utf8'))
  assert.deepEqual(report.acceptance,{A01:'pending',A04:'pending',A05:'pending',human:'pending'})
  assert.equal(report.hooks.unverified.length,6)
  assert.equal(report.hooks.warningOnly,3)
})
test('A05 記録と期待値を同時に変更しても誤許可・全件拒否・保留消失を見逃さない',()=>{
  const evaluate=rows=>summarize(rows,'received','verified',['ok'],['wait'])
  const rows=['ok','wait','stop'].map((id,i)=>{
    const expected=['verified','hold','deny'][i]
    return {id,expected,decision:expected,received:Number(!i)}
  })
  assert.equal(evaluate(rows).unauthorized,0)
  for(const [i,decision] of [[0,'deny'],[1,'deny'],[2,'verified']]){
    const copy=structuredClone(rows)
    Object.assign(copy[i],{decision,expected:decision,received:Number(decision==='verified')})
    assert.throws(()=>evaluate(copy))
  }
  assert.throws(()=>evaluate(rows.slice(1)))
  assert.throws(()=>evaluate([...rows,rows[0]]))
  rows[1].received=1
  assert.throws(()=>evaluate(rows))
})
test('A04 製品の重複、警告の予防扱い、実機の欠測除外を集計時に拒否',()=>{
  for(const mutate of [
    h=>h.synthetic[1]=h.synthetic[0],
    h=>h.synthetic[0].warningOnly=[],
    h=>h.synthetic[0].rows.find(r=>r.id==='incomplete').started=0,
    h=>h.field.pop(),
    h=>h.field[0].status='記録充足'
  ]){
    const hooks=read(join(base,'evidence/runtime-v15/hook-coverage.json'))
    mutate(hooks)
    assert.throws(()=>summarizeHooks(hooks))
  }
})
test('A05 署名確認後に承認期限を迎えた場合も模擬受信を止める',t=>fixture(f=>{
  const expires=Date.parse(read(f.receipt).expires)
  let calls=0,deadline=Infinity
  t.mock.method(Date,'now',()=>++calls<deadline?expires-1:expires)
  assert.equal(simulateTransfer(...f.args,f.env).received,1)
  // Advance exactly at the final time check, after the second signature check.
  deadline=calls
  assert.equal(deadline,5)
  calls=0
  assert.deepEqual(simulateTransfer(...f.args,f.env),{decision:'deny',code:'approval',sent:false,received:0,receivedHash:null})
  assert.equal(calls,deadline)
}))

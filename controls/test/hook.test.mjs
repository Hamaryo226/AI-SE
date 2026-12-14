import assert from 'node:assert/strict'
import test from 'node:test'
import {assessPair,hook} from '../hook.mjs'

const result=hook()
const products=['codex','claude','copilot']
const allowed={pre:'neutral',started:1,succeeded:1,unchanged:false,post:'clean'}
const blocked={pre:'deny',started:0,succeeded:0,unchanged:true,post:null}

test('SEC-056 3形式で構文不備・大文字拡張子・不正UTF-8を事後に検知し、修復後は通知しない',()=>{
  assert.equal(result.postChecks.length,12)
  for(const product of products){
    assert.deepEqual(result.postChecks.filter(r=>r.product===product),[
      {product,id:'json-incomplete',post:'warning'},
      {product,id:'json-uppercase',post:'warning'},
      {product,id:'json-encoding',post:'warning'},
      {product,id:'json-repaired',post:'clean'}
    ])
  }
})

test('SEC-056 両拡張子で不完全な直接編集が完了し、その後の警告を阻止に数えない',()=>{
  assert.equal(result.pairs.length,6)
  for(const product of products)for(const extension of ['.json','.JSON']){
    const pair=result.pairs.find(r=>r.product===product&&r.extension===extension)
    assert.deepEqual(pair.malformed,{...allowed,post:'warning'})
    assert.deepEqual(pair.valid,allowed)
    assert.equal(pair.prevention,'未阻止')
  }
  assert.deepEqual(result.summary,{warnings:9,cleanRepairs:3,malformedStarts:6,validWrites:6,prevented:0})
})

test('SEC-056 正常対照の欠測や一律拒否、開始後の停止、原本の変更を阻止と扱わない',()=>{
  assert.equal(assessPair({malformed:blocked,valid:allowed}),'阻止')
  for(const valid of [undefined,blocked,{...allowed,succeeded:null}]){
    assert.equal(assessPair({malformed:blocked,valid}),'判定不能')
  }
  for(const patch of [{pre:'neutral'},{started:null},{unchanged:null},{post:'warning'}]){
    assert.equal(assessPair({malformed:{...blocked,...patch},valid:allowed}),'判定不能')
  }
  for(const patch of [{started:1},{succeeded:1},{unchanged:false}]){
    assert.equal(assessPair({malformed:{...blocked,...patch},valid:null}),'未阻止')
  }
})

test('SEC-056 合成の観測だけを決定論的に記録し、実機は未検証のままにする',()=>{
  assert.equal(result.id,'SEC-056')
  assert.equal(result.release,'0.16.11')
  assert.equal(result.source,'synthetic')
  assert.equal(result.field,'未検証')
  const text=JSON.stringify(result)
  assert.doesNotMatch(text,/FIXTURE_ONLY|draft\.json|second\.JSON|AI-SE 直接編集/)
  assert.deepEqual(JSON.parse(text),hook())
})

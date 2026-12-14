import test from 'node:test'
import assert from 'node:assert/strict'
import {pairs} from '../pairs.mjs'
import {read} from '../../preview/src/policy.mjs'

const sample=()=>read(new URL('../examples/comparison.json',import.meta.url))

test('純増だけで判定せず、両方正答・改善・後退・欠測を含む分母を復元',()=>{
  const data=sample()
  const result=pairs(data)
  assert.deepEqual(result.totals,{n:4,previous:2,candidate:3,net:1})
  assert.deepEqual(result.correctBoth,['A'])
  assert.deepEqual(result.improved,['B','D'])
  assert.deepEqual(result.regressed,['C'])
  assert.deepEqual(result.unpaired,[{id:'E',missing:['candidate']}])
  assert.equal(result.complete,false)
  assert.equal(result.publicationApproved,false)
  data.previous.rows.reverse()
  assert.deepEqual(pairs(data),result)
})
test('片側全滅、両方欠落は0点扱いせず、両者誤答の場合と分ける',()=>{
  const data=sample()
  data.previous.rows=[]
  assert.equal(pairs(data).totals,null)
  assert.deepEqual(pairs(data).unpaired.at(-1).missing,['previous','candidate'])
  const wrong=sample()
  wrong.candidate.rows[1].correct=false
  assert.deepEqual(pairs(wrong).wrongBoth,['B'])
})
test('対象外・同じ問の再利用・証跡の重複・条件の混在・型誤り・旧新版の重複を拒否',()=>{
  for(const modify of [
    x=>x.cases.pop(),x=>x.cases.push('A'),x=>x.candidate.rows[0].id='B',
    x=>x.candidate.rows[0].evidence='v1-A',x=>x.candidate.conditions='other',
    x=>x.previous.rows[1].correct=1,x=>x.previous.version='v2',x=>x.approved=true
  ]){
    const data=sample()
    modify(data)
    assert.throws(()=>pairs(data))
  }
})
test('欠測・誤答・正答の旧新4題の全6561通りで直接集計と照合する',()=>{
  for(let mask=0;mask<6561;mask++){
    let n=mask
    const spec=sample()
    spec.cases.pop()
    const scores=[]
    for(const v of ['previous','candidate']){
      const row=spec.cases.map(()=>{const x=n%3;n=Math.floor(n/3);return x-1})
      scores.push(row)
      spec[v].rows=row.flatMap((score,i)=>score<0?[]:[{id:spec.cases[i],correct:!!score,evidence:v+i}])
    }
    const [a,b]=scores
    const indexes=[0,1,2,3].filter(i=>a[i]!==-1&&b[i]!==-1)
    const count=v=>indexes.reduce((acc,i)=>acc+v[i],0)
    const r=pairs(spec)
    assert.equal(r.unpaired.length,4-indexes.length)
    assert.deepEqual(r.totals,indexes.length?{n:indexes.length,previous:count(a),candidate:count(b),net:count(b)-count(a)}:null)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {data,versions,documents,inputs} from '../review.mjs'
const info=data('inputs/versions')
const labels=versions()
const read=(code)=>[1,2].map(n=>data('reviews/'+code+n))
const assess=(code,judges,bundle=info[code].current.hash)=>documents(info[code].name,bundle,labels[code],judges)
test('固定した3組の匿名資料を原本から復元し、H01の匿名票を保存',()=>{
  inputs()
  for(const code of Object.keys(info)){
    const rows=assess(code,read(code))
    assert.equal(rows.length,64)
    const version=rows.find(r=>r.id==='H01')
    assert.equal(version.ok,true)
    assert.ok(version.masked.marks.every(n=>n<=0))
    assert.equal(version.ballots.length,2)
  }
})
test('別版、票の複製、根拠の欠落、通番の範囲外を拒否',()=>{
  for(const code of Object.keys(info)){
    const ballots=read(code)
    assert.throws(()=>assess(code,ballots,info[code].previous.hash))
    assert.throws(()=>assess(code,[ballots[0],ballots[0]]))
    for(const change of [d=>d.marks.pop(),d=>d.marks[0][0]=1e6,d=>delete d.reasons.D01,d=>d.reasons.D01=' '.repeat(10)]){
      const copy=structuredClone(ballots)
      change(copy[0])
      assert.throws(()=>assess(code,copy))
    }
  }
})
test('片方の指摘は保留、両者の不合格は差し戻し',()=>{
  const ballots=read('D')
  ballots[0].marks[0][0]=0
  assert.equal(assess('D',ballots)[0].ok,null)
  ballots[1].marks[0][0]=0
  assert.equal(assess('D',ballots)[0].ok,false)
  const pair=read('H')
  pair[0].D.ok=false
  assert.equal(versions(pair).D.ok,null)
  pair[1].D.ok=false
  assert.equal(versions(pair).D.ok,false)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {read,fixture} from '../bridge.mjs'
import {screenBatch,swap} from '../integrity.mjs'

test('LK-20 同一支店・同額の入替え。固定長の集合が同じでも双方を保留する',()=>{
  const result=swap()
  assert.deepEqual(result,read('evidence/swap.json'))
  const {before,after}=result
  const lines=data=>data.lines.map(r=>r.record).sort()
  assert.deepEqual(lines(before),lines(after))
  for(const previous of before.lines){
    const current=after.lines.find(r=>r.contract===previous.contract)
    assert.notEqual(current.record,previous.record)
    assert.equal(current.state,'READY')
  }
  assert.equal(before.lookup.status,200)
  assert.deepEqual(after.lookup,{status:409,row:null})
  assert.deepEqual(after.inspection,{conflicts:2,feeChanges:1,unmapped:1,decision:'stop',authorization:'none'})
})

test('LK-21 法人・支店差、対応欠落と孤立行を判別し、運用中の差異で自動許可しない',()=>{
  const data=fixture()
  assert.deepEqual(screenBatch(data),{conflicts:0,feeChanges:1,unmapped:1,decision:'review',authorization:'none'})
  for(const alter of [
    d=>d.legacy.pop(),d=>d.current.pop(),d=>d.mapping.shift(),
    d=>{d.legacy[0].branch='99'},d=>{d.current[3].contract='K9999'},
    d=>{d.mapping[0].tenant='Z'}
  ]){
    const broken=structuredClone(data)
    alter(broken)
    const result=screenBatch(broken)
    assert.equal(result.decision,'stop')
    assert.equal(result.authorization,'none')
  }
})

test('LK-22 壊れた原票は照合自体を中断する',()=>{
  for(const alter of [
    d=>d.legacy.push(d.legacy[0]),d=>d.mapping.push(d.mapping[0]),
    d=>{d.current[0].contract=d.current[1].contract},d=>{d.current[1].fee=-1},
    d=>{d.mapping[0].id='999'},d=>{d.legacy=[]}
  ]){
    const broken=fixture()
    alter(broken)
    assert.throws(()=>screenBatch(broken))
  }
})

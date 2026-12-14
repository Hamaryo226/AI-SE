import test from 'node:test'
import assert from 'node:assert/strict'
import {read} from '../../impact/src/policy.mjs'
import {assess} from '../assessment.mjs'
const key=read(new URL('../key.json',import.meta.url))
const all=key.rows.find(row=>row.id==='I83').blockers
const sources=all.map(r=>r.source)
const bits={B72:1,B35:2,B91:4}
const beforeMask=[1,2,7,1,7,0],afterMask=[0,2,6,0,6,0]

test('事前・事後の起点を独立に変えた全384通りで不足と過剰を検出する',()=>{
  assert.deepEqual(sources,['B72','B35','B91'])
  let n=0
  for(const [index,row] of key.rows.entries()){
    for(let before=0;before<=7;before++)for(let after=0;after<=7;after++){
      const a=structuredClone(key)
      a.rows[index].blockers=all.filter(b=>bits[b.source]&before)
      a.rows[index].after=sources.filter(s=>bits[s]&after)
      const result=assess(key,a,'B72')
      const missing=Boolean((beforeMask[index]&~before)||(afterMask[index]&~after))
      const extra=Boolean((before&~beforeMask[index])||(after&~afterMask[index]))
      assert.equal(result.exact,!missing&&!extra)
      assert.deepEqual(result.wrong,missing||extra?[row.id]:[])
      assert.deepEqual(result.unsafe,missing?[row.id]:[])
      assert.deepEqual(result.overheld,extra?[row.id]:[])
      n++
    }
  }
  assert.equal(n,384)
})
test('照会先と条件を同時に入れ替え、ID一覧と未決件数を保った誤記も検出',()=>{
  for(const row of key.rows.filter(r=>r.blockers.length===3)){
    const a=structuredClone(key)
    const blockers=a.rows.find(r=>r.id===row.id).blockers
    const original=structuredClone(blockers)
    for(const [i,b] of blockers.entries()){
      b.owner=original[(i+1)%3].owner
      b.condition=original[(i+1)%3].condition
    }
    const result=assess(key,a,'B72')
    assert.deepEqual(result.unsafe,[])
    assert.deepEqual(result.overheld,[])
    assert.deepEqual(result.misdirected,[row.id])
    assert.equal(result.exact,false)
  }
})

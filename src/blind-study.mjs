// Append-only by convention: retain an independent copy of the key hash before review.
import {randomInt} from 'node:crypto'
import {digest} from './policy.mjs'
import {hasBasis} from './assessment.mjs'
import assert from 'node:assert/strict'

const unique=keys=>new Set(keys).size===keys.length
export function blindSet(packets){
  const ids=Object.keys(packets).sort()
  assert.ok(ids.length>1&&ids.length<=26)
  for(let n=ids.length-1;n>0;n--){
    const other=randomInt(n+1)
    ;[ids[n],ids[other]]=[ids[other],ids[n]]
  }
  const key=ids.map((id,i)=>({code:String.fromCharCode(65+i),id,sha256:digest(packets[id])}))
  return {key,keyHash:digest(JSON.stringify(key))}
}
export function checkMarks(packets,record,marks,width){
  const {key,keyHash}=record
  assert.ok(Number.isSafeInteger(width)&&width>0&&width<=40)
  assert.ok(Array.isArray(key)&&key.length>1&&key.length<=26&&digest(JSON.stringify(key))===keyHash)
  assert.deepEqual(key.map(k=>k.id).sort(),Object.keys(packets).sort())
  assert.ok(Array.isArray(marks)&&marks.length===key.length&&unique(marks.map(row=>row.code)))
  return key.map(({id,code,sha256},i)=>{
    assert.equal(code,String.fromCharCode(65+i))
    assert.equal(sha256,digest(packets[id]))
    const row=marks.find(r=>r.code===code)
    assert.ok(row&&row.sha256===sha256&&hasBasis(row.basis)&&typeof row.critical==='boolean')
    assert.ok(Array.isArray(row.points)&&row.points.length===width&&row.points.every(n=>[0,0.5,1].includes(n)))
    return {code,id,points:[...row.points],critical:row.critical,sum:row.points.reduce((a,b)=>a+b)}
  }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)
}
export function differences(left,right){
  assert.equal(left.length,right.length)
  const changed=[]
  for(const [i,r] of left.entries()){
    const s=right[i]
    assert.equal(r.id,s.id)
    assert.equal(r.points.length,s.points.length)
    for(const [j,point] of r.points.entries()){
      if(s.points[j]!==point)changed.push({id:r.id,axis:j+1,left:point,right:s.points[j]})
    }
    if(r.critical!==s.critical)changed.push({id:r.id,axis:'critical',left:r.critical,right:s.critical})
  }
  return changed
}

// Diagnostics for the frozen 30-row exercise only. The two existing oracles
// decide eligibility. This comparison independently explains ranking mistakes.
import assert from 'node:assert/strict'
import {raw,data} from './review.mjs'
import {solve} from '../trials/lease.mjs'

const table=raw('inputs/exam.md').toString()
const expected=solve(table)
const records=new Map(table.split('\n').filter(line=>/^\|R\d+\|/.test(line)).map(line=>{
  const [,id,contract,site,,,received,device,,,day]=line.split('|')
  assert.match(received,/^\d\d:\d\d$/)
  assert.match(day,/^\d\d$/)
  return [id,{id,contract,site,received,device,day}]
}))
assert.equal(records.size,30)
export function compare(a,b){
  const first=records.get(a),second=records.get(b)
  assert.ok(first&&second&&first!==second)
  const order=first.contract==='J'?['contract','day','received','id']:['contract','received','day','id']
  const key=order.find(k=>first[k]!==second[k])
  const desc=key==='received'&&first.contract==='J'
  const ahead=(first[key]<second[key])!==desc
  return {a,b,key,direction:desc?'desc':'asc',values:[first[key],second[key]],ahead}
}
function group(id,condition){
  const {contract,site,device}=records.get(id)
  return [contract,contract==='J'&&condition!=='C'?site:'',device].join('/')
}
export function diagnose(cases){
  assert.deepEqual(cases.map(c=>c.id),expected.map(c=>c.id))
  return cases.map(({id,dispatch,hold,exclude},index)=>{
    assert.deepEqual([...dispatch,...hold,...exclude].sort(),[...records.keys()].sort())
    const key=expected[index].dispatch
    const missing=key.filter(r=>!dispatch.includes(r))
    const extra=dispatch.filter(r=>!key.includes(r))
    const conflicts=missing.flatMap(a=>extra.filter(b=>group(a,id)===group(b,id)).map(b=>compare(a,b)))
    const inversions=dispatch.slice(1).map((r,i)=>compare(dispatch[i],r)).filter(v=>!v.ahead)
    return {id,sameCount:key.length===dispatch.length,missing,extra,conflicts,inversions}
  })
}
export function examples(folder){
  return [1,2,3].map(n=>diagnose(data(folder+'/'+n+'/answer').cases))
}

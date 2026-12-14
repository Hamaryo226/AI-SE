import assert from 'node:assert/strict'
import {isDeepStrictEqual as same} from 'node:util'
import {readFileSync} from 'node:fs'
import {parseTrialJson} from '../ridge/src/trial-json.mjs'

export const data=name=>parseTrialJson(readFileSync(new URL(name,import.meta.url)))
export const expected=data('inputs/expected.json')
export const criteria=data('inputs/criteria.json')
const request=readFileSync(new URL('inputs/request.md',import.meta.url),'utf8')
export const input=parseTrialJson(request.split('```json')[1].split('```')[0])
const sum=values=>values.reduce((a,b)=>a+b,0)
function resolve(rows,fault){
  const maximum=Math.max(...rows.map(r=>r.v))
  let current=rows.filter(r=>r.v===maximum)
  if(fault==='last-row')current=[rows.at(-1)]
  if(fault==='prefer-first')current=[current[0]]
  if(fault==='prefer-last')current=[current.at(-1)]
  const effective=r=>[r.a,r.b,r.event,...(r.event==='X'?[r.out,r.in]:[]),...(fault==='keep-note'?[r.note]:[])]
  if(new Set(current.map(r=>JSON.stringify(effective(r)))).size>1)return '競合'
  const {a,b,event,out,in:start}=current[0]
  const readings=event==='X'?[a,b,out,start]:[a,b]
  if(readings.includes(null)){
    const older=rows.filter(r=>r.v<maximum)
    if(fault==='use-prior'&&older.length)return resolve(older,fault)
    return '欠測'
  }
  if(event==='X'){
    const first=out-a,second=b-(fault==='assume-new-zero'?0:start)
    const bad=fault==='net-only'?first+second<0:fault==='ignore-old'?second<0:fault==='ignore-new'?first<0:Math.min(first,second)<0
    return bad?'不整合':first+second
  }
  if(event==='N'&&!(fault==='auto-wrap'&&a>b))return b>=a?b-a:'不整合'
  if(b>=a&&!(fault==='accept-equal'&&a===b)&&fault!=='no-direction')return '不整合'
  return (fault==='wrong-modulus'?9999:10000)+b-a
}
function amount(n,fault){
  const excess=BigInt(Math.max(n-(fault==='skip-page'?101:100),0))
  const tenths=excess<=50n||fault==='flat'?16n*excess:800n+24n*(excess-50n)
  return Number((tenths+(fault==='round-yen'?5n:0n))/10n)
}
export function model({contracts,readings},fault=null){
  const result=contracts.map(c=>{
    const machines=[...new Set(readings.filter(r=>r.c===c).map(r=>r.d))].sort()
    const units=machines.map(d=>[d,resolve(readings.filter(r=>r.d===d&&(r.c===c||fault==='merge-contracts')),fault)])
    const known=units.filter(r=>Number.isSafeInteger(r[1]))
    const held=known.length!==units.length,subtotal=sum(known.map(r=>r[1]))
    const pages=held&&!['charge-known','hold-pages'].includes(fault)?null:subtotal
    const yen=held&&fault!=='charge-known'?null:fault==='price-each'?sum(known.map(r=>amount(r[1]))):amount(pages,fault)
    return {c,units:held&&fault==='drop-known'?units.filter(r=>typeof r[1]==='string'):units,pages,yen}
  })
  if(fault==='global-hold'&&result.some(r=>r.yen===null))for(const r of result)r.pages=r.yen=null
  return result
}
const valid=x=>Number.isSafeInteger(x)&&x>=0
export function grade(answer){
  assert.ok(Array.isArray(answer))
  assert.deepEqual(answer.map(r=>r.c),input.contracts)
  for(const r of answer){
    assert.deepEqual(Object.keys(r).sort(),['c','pages','units','yen'])
    assert.ok([r.pages,r.yen].every(v=>v===null||valid(v)))
    assert.ok(Array.isArray(r.units))
    for(const t of r.units)assert.ok(Array.isArray(t)&&t.length===2&&typeof t[0]==='string'&&(valid(t[1])||['競合','欠測','不整合'].includes(t[1])))
    const ids=r.units.map(t=>t[0])
    assert.deepEqual(ids,[...new Set(ids)].sort())
  }
  const entry=(arr,c)=>arr.find(r=>r.c===c)
  const unit=(arr,c,d)=>entry(arr,c).units.find(([id])=>d===id)?.[1]
  const exact=answer.filter((r,i)=>same(r,expected[i])).length
  const byId=Object.fromEntries(criteria.map(rule=>{
    const units=[...(rule.units??[]),...(rule.known??[])]
    const ok=units.every(([c,d])=>unit(answer,c,d)===unit(expected,c,d))&&
      (rule.amounts??[]).every(c=>same(entry(expected,c),entry(answer,c)))&&
      (rule.holds??[]).every(c=>entry(answer,c).yen===null&&entry(answer,c).pages===null)&&
      (!rule.holds||answer.every((r,i)=>[r.pages,r.yen].every((v,j)=>(v===null)===([expected[i].pages,expected[i].yen][j]===null))))
    return [rule.id,ok]
  }))
  return {exact,byId,all:same(answer,expected),different:answer.filter((r,i)=>!same(r,expected[i])).map(r=>r.c)}
}
export function sensitivity(){
  assert.deepEqual(model(input),expected)
  return criteria.flatMap(({id,changes})=>changes.map(change=>{
    const actual=grade(model(input,change))
    assert.equal(actual.byId[id],false,id+'/'+change)
    return {id,change,detectedBy:Object.keys(actual.byId).filter(k=>!actual.byId[k]),different:actual.different}
  }))
}

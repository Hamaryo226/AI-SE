// Two synthetic data sets. Replay expected reservations separately from the observed quantity log.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const source=file=>readFileSync(new URL(file,import.meta.url),'utf8')
export function replay(file){
  const alt=file==='transfer.md'
  assert.ok(alt||file==='problem.md')
  const lines=source(file).split('\n').filter(line=>/^\|\d+\|/.test(line))
  const available=alt?{Z南:3,Z北:7,Q南:4}:{A東:10,A西:8,B東:6}
  const logged={...available}
  const held=new Map(),records=new Map()
  const rows=lines.map(line=>{
    const [,seq,site,id,command,delta]=line.split('|')
    assert.ok(Object.hasOwn(available,site)&&/^\d+$/.test(id)&&/^[+-]?\d+$/.test(delta))
    const [,op,ref,n]=command.match(/^(予約|解除) ([A-Z]\d*) (\d+)個?$/u)
    return {seq:Number(seq),site,id,op,ref,units:Number(n),delta:Number(delta)}
  })
  assert.equal(rows.length,alt?7:9)
  assert.equal(new Set(rows.map(r=>r.seq)).size,rows.length)
  if(alt)rows.sort((a,b)=>a.seq-b.seq)
  const events=rows.map(({seq,site,id,op,ref,units,delta})=>{
    const key=JSON.stringify([alt?site[0]:site,id])
    const body=JSON.stringify([site,op,ref,units])
    const reservation=site+'/'+ref
    const remaining=held.get(reservation)??0
    const record=records.get(key)
    let expected=0,status
    if(record)status=record.body===body?'再掲・'+record.status:'保留'
    else{
      if(op==='予約'&&units<=available[site])expected=-units
      if(op==='解除'&&units<=remaining)expected=units
      status=expected?'成立':'不成立'
      records.set(key,{body,status,seq})
      held.set(reservation,remaining-expected)
    }
    available[site]+=expected
    logged[site]+=delta
    return {seq,site,id,status,first:record?.seq??seq,expected,delta,available:available[site],logged:logged[site],
      difference:logged[site]-available[site]}
  })
  return {file,events,available,logged,expectedReservations:Object.fromEntries(held),
    differentMovements:events.filter(r=>r.delta!==r.expected).map(r=>r.seq),
    actualReservations:null,actualResponses:null,releaseApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(['problem.md','transfer.md'].map(replay),null,2))

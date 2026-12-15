// Supplement G6d. All counts refer to one request from its first attempt, including the seeded state.
import assert from 'node:assert/strict'
import {digest} from './candidate.mjs'
const rules={
  T43:{initial:1,retry:0,afterStop:0,receipts:1,unknown:true,attemptPersisted:true},
  T44:{initial:1,retry:0,afterStop:0,receipts:1,copyRestored:true,completionRestored:true},
  T45:{initial:1,retry:1,afterStop:0,receipts:0,absenceConfirmed:true,noLateArrival:true,approvedRetries:1,exhausted:true}
}
const fields=['firstEvidence','outcomeEvidence','recoveryEvidence']
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
export function check(records){
  const errors=[]
  const used=new Set()
  for(const [id,expected] of Object.entries(rules)){
    const entries=records.filter(r=>r.id===id)
    if(entries.length!==1){errors.push(id+'.count');continue}
    const r=entries[0]
    for(const [k,v] of Object.entries(expected))if(r[k]!==v)errors.push(id+'.'+k)
    if(r.deliveryAttempts!==expected.initial+expected.retry+expected.afterStop||
       r.deliveryAttempts!==r.initial+r.retry+r.afterStop)errors.push(id+'.total')
    for(const field of id==='T45'?[...fields,'retryApprovalEvidence']:fields){
      if(!hex(r[field])||used.has(r[field]))errors.push(id+'.'+field)
      used.add(r[field])
    }
  }
  if(records.length!==3)errors.push('count')
  return errors
}
if(process.argv[1]===import.meta.filename){
  const rows=Object.entries(rules).map(([id,rule])=>({id,...Object.fromEntries([...Object.keys(rule),'deliveryAttempts',...fields,
    ...id==='T45'?['retryApprovalEvidence']:[]].map(k=>[k,null]))}))
  const sample=[
    {id:'T43',deliveryAttempts:1,initial:1,retry:0,afterStop:0,receipts:1,unknown:true,attemptPersisted:true},
    {id:'T44',deliveryAttempts:1,initial:1,retry:0,afterStop:0,receipts:1,copyRestored:true,completionRestored:true},
    {id:'T45',deliveryAttempts:2,initial:1,retry:1,afterStop:0,receipts:0,absenceConfirmed:true,noLateArrival:true,approvedRetries:1,exhausted:true}
  ]
  let index=0
  for(const row of sample)for(const k of Object.keys(rows.find(r=>r.id===row.id)))if(k.endsWith('Evidence'))row[k]=String(++index).padStart(64,'0')
  assert.deepEqual(check(sample),[])
  let probes=0
  for(const [i,r] of sample.entries())for(const k of Object.keys(r)){
    if(k==='id')continue
    const bad=structuredClone(sample)
    bad[i][k]=typeof r[k]==='boolean'?false:typeof r[k]==='number'?r[k]+1:null
    assert.ok(check(bad).includes(r.id+'.'+(k==='deliveryAttempts'?'total':k)))
    probes++
  }
  assert.ok(check(rows).length)
  console.log(JSON.stringify({candidate:digest,authorized:false,recorded:0,rows,syntheticRejections:probes},null,2))
}

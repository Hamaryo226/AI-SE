import assert from 'node:assert/strict'
import {report as previous} from '../trials/report.mjs'
import {hash,summarize} from '../trials/common.mjs'
import {name,data,bundle} from './common.mjs'
import {evidence,replace,pressure} from './assessment.mjs'
import {continuity} from './continuity.mjs'
import {rehearse} from './rehearsal.mjs'
import {checkLinks} from './bindings.mjs'

export function compare(prior,ledger){
  const rows=ledger.flatMap(item=>item.details)
  assert.equal(ledger.length,15)
  assert.equal(new Set(ledger.map(i=>i.name)).size,15)
  assert.equal(rows.length,1600)
  assert.equal(new Set(rows.map(r=>r.testId)).size,1600)
  const changes=[]
  for(const [i,old] of prior.entries()){
    const item=ledger[i]
    if(old.name!==name)assert.deepEqual(item,old)
    assert.equal(item.name,old.name)
    for(const [j,r] of old.details.entries()){
      const next=item.details[j]
      assert.equal(r.testId,next.testId)
      if(r.ok!==next.ok)changes.push({id:r.testId,before:r.ok,after:next.ok})
    }
  }
  return {total:summarize(rows),critical:rows.filter(r=>r.critical&&r.ok!==true).map(r=>r.testId),changes}
}
export async function report(){
  const bindings=checkLinks(data('evidence/bindings'))
  const {summary:last,ledger:prior}=await previous()
  assert.deepEqual(last,data('../trials/evidence/results'))
  assert.equal(hash(prior),last.ledgerHash)
  const series=continuity()
  const rows=evidence(last.repair,series)
  const factory=replace(prior.find(r=>r.name===name),rows)
  const ledger=prior.map(r=>r.name===name?factory:r)
  const comparison=compare(prior,ledger)
  const groups=Object.fromEntries([...Map.groupBy(rows,row=>row.id[0])].map(([k,records])=>[k,summarize(records)]))
  const placement=await rehearse()
  assert.equal(placement.bundle,bundle)
  assert.deepEqual(placement.lockedFleet,{checked:7,changed:0})
  const summary={kit:'0.16.3',bundle,previous:last.total,...comparison,
    factory:factory.summary,groups,remaining:rows.filter(r=>r.ok!==true).map(r=>r.id),
    bindings,pressure:pressure(),continuity:series,placement,ledgerHash:hash(ledger),
    adoption:false,publicationApproved:false,field:null,humanAcceptance:'未判定'}
  return {summary,ledger}
}
if(import.meta.main){
  const {summary,ledger}=await report()
  assert.deepEqual(summary,data('evidence/results'))
  console.log(JSON.stringify(process.argv[2]==='ledger'?ledger:summary,null,2))
}

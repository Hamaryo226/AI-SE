import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {evaluate} from './judge.mjs'
import {integrate} from './ledger.mjs'
const r=evaluate(),{rows,summary,csv}=integrate(r)
const save=(name,value)=>fs.writeFileSync(join(import.meta.dirname,name),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const reports=['base','candidate','repaired'].map(key=>{
  const {trials,criteria,memo,ready}=r[key]
  assert.equal(trials.length,3)
  const correct=type=>trials.reduce((n,t)=>n+t[type].exact,0)
  return {key,common:correct('common'),extra:correct('extra'),criteria,memo,ready,rejected:trials.filter(t=>t.ready!==true).map(t=>t.draft)}
})
save('results.json',r)
save('ledger.json',rows)
save('ledger.csv',csv)
save('summary.json',{audit:r.audit,subject:r.subject,reports,summary,publicationApproved:false,humanAcceptance:'pending'})
console.log(JSON.stringify({total:summary.total,reports}))

import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {recover} from './recovery.mjs'
import {recoveryRows,update} from './ledger.mjs'
import {table} from './table.mjs'
import assert from 'node:assert/strict'
import {read} from '../ridge/src/policy.mjs'
import {base} from '../ridge/src/distribution.mjs'
const observations={}
for(const name of ['roles','security','sprint','delivery']){
  const {measure}=await import('./'+name+'.mjs')
  observations[name]=await measure()
}
const recovery=await recover()
observations.recovery={rows:recoveryRows(recovery)}
const result=update(observations)
const {rows,summary}=result
assert.equal(summary.failed.length,0)
const save=(key,data)=>writeFileSync(join(import.meta.dirname,key),typeof data==='string'?data:JSON.stringify(data,null,2)+'\n',{flag:'wx'})
save('observations.json',observations)
save('recovery.json',recovery)
save('ledger.json',rows)
save('ledger.csv',table(result))
const local=read(join(base,'evidence/local.json'))
save('summary.json',{audit:'0.16.36',subject:local.release,summary,field:read(join(base,'evidence/field.json')).recorded,
  officeUnverified:read(join(base,'evidence/office.json')).deliverables.unverified,
  humanAcceptance:'pending',publicationApproved:false})
console.log(JSON.stringify(summary.total))

import {candidate,digest} from './candidate.mjs'
import {mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
using temp=mkdtempDisposableSync(join(tmpdir(),'AI-SE-P1-'))
const cwd=temp.path
candidate(cwd)
const run=spawnSync(process.execPath,['g2/mutations.mjs'],{cwd,encoding:'utf8',timeout:60000})
assert.equal(run.status,0,run.stderr)
const checks=run.stdout.trim().split(/^fault=/m).slice(1).map((body,i)=>{
  const state=['none','hook','lookup','payment','none'][i]
  assert.equal(body.split('\n')[0],state+' exit='+(state==='none'?0:1))
  const results=Object.fromEntries([...body.matchAll(/^# (hook|lookup|payment) (.*)$/gm)].map(m=>[m[1],JSON.parse(m[2])]))
  const failed=[...body.matchAll(/^not ok \d+ - (\w+)$/gm)].map(m=>m[1])
  assert.deepEqual(failed,state==='none'?[]:[state])
  return {state,failed,results}
})
assert.equal(checks.length,5)
assert.deepEqual(checks[0],checks.at(-1))
for(const [i,name] of ['hook','lookup','payment'].entries()){
  assert.deepEqual(Object.keys(checks[0].results).sort(),['hook','lookup','payment'])
  for(const key of Object.keys(checks[0].results)){
    const original=checks[0].results[key],changed=checks[i+1].results[key]
    if(key===name)assert.notDeepEqual(changed,original)
    else assert.deepEqual(changed,original)
  }
}
const load=p=>import(pathToFileURL(join(cwd,p)))
const {members,finance}=await load('g2/inputs.mjs')
const {account}=await load('g2/account.mjs')
const {issue,cancel}=await load('lab/model.mjs')
const row=members().members[0]
const invoice=()=>account(row)
const main=invoice()
assert.deepEqual(main.snapshot(),{due:905,state:'ISSUED',entries:[]})
const first=main.pay(finance,'P1',400)
assert.deepEqual(first,{due:505,version:2})
const partial=main.snapshot()
assert.deepEqual(partial,{due:505,state:'ISSUED',entries:[{requestId:'P1',yen:400}]})
assert.throws(()=>main.cancel(),/PAID_OR_PARTIAL/)
assert.deepEqual(main.snapshot(),partial)
const bad=[506,0,-1,0.5,'400',Number.NaN,Infinity,null]
for(const yen of bad){
  assert.throws(()=>main.pay(finance,'P2',yen),/PAYMENT_REJECTED/)
  assert.deepEqual(main.snapshot(),partial)
}
assert.deepEqual(main.pay(finance,'P1',400),first)
assert.deepEqual(main.snapshot(),partial)
assert.deepEqual(main.pay(finance,'P2',505),{due:0,version:3})
const paid=main.snapshot()
assert.deepEqual(paid,{due:0,state:'PAID',entries:[...partial.entries,{requestId:'P2',yen:505}]})
assert.deepEqual(main.pay(finance,'P1',400),{due:505,version:2})
assert.throws(()=>main.pay(finance,'P1',401),/CONFLICT/)
assert.throws(()=>main.pay({...finance,role:'clerk'},'P1',400),/FORBIDDEN/)
assert.throws(()=>main.pay(finance,'P3',1),/PAYMENT_REJECTED/)
assert.deepEqual(main.snapshot(),paid)
const cancelled=invoice()
cancelled.cancel()
assert.throws(()=>cancelled.pay(finance,'P1',400),/PAYMENT_REJECTED/)
assert.deepEqual(cancelled.snapshot(),{due:0,state:'CANCELLED',entries:[]})
const original=issue(row,'2027-02',1)
assert.equal(original.total,905)
assert.equal(cancel(original).total,905)
assert.equal(original.due,905)
const scope=[]
for(const [actor,id,expected] of [['F','P1',505],['F','P2',105],['F2','P1',105]]){
  const a=invoice()
  a.pay(finance,'P1',400)
  const response=a.pay({...finance,id:actor},id,400)
  const state=a.snapshot()
  assert.equal(state.due,expected)
  assert.equal(state.entries.length,expected===505?1:2)
  scope.push({actor,id,response,state})
}
console.log(JSON.stringify({digest,checks,payment:{partial,invalidAmounts:bad.length,paid,replayAfterPaid:first,cancelled:cancelled.snapshot(),retainedTotal:905,scope},
 productExecutions:0,dbRuns:0,financeDecision:null},null,2))

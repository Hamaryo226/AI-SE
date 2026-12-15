// Additional M-04 and M-06 observations on the sealed v0.16.42 test modules.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,writeFileSync,mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {candidate,digest} from './candidate.mjs'
using tmp=mkdtempDisposableSync(join(tmpdir(),'AI-SE-members-'))
const cwd=tmp.path
candidate(cwd)
const load=(path,tag='')=>import(pathToFileURL(join(cwd,path)).href+tag)
const {members,clerk,finance}=await load('g2/inputs.mjs')
const {lookupLegacy}=await load('member-system/work/03-lookup/lookup.mjs')
const {account}=await load('g2/account.mjs')
const {nightly,Renewals}=await load('lab/model.mjs')
const data=members()
const row=data.members[0]
const snapshots=[]
const active={...clerk,id:'C'}
for(const change of [{role:'reader'},{tenant:'B'},{branch:'02'},{generation:2},{userId:'other'}]){
  const req=lookupLegacy(data,clerk,{mode:'legacy',number:'00001234'})
  assert.equal(req.body.renew,true)
  assert.equal(req.getContract(clerk,req.body.id).status,200)
  const altered=req.getContract({...clerk,...change},req.body.id)
  assert.deepEqual(altered,{status:403})
  snapshots.push({attribute:Object.keys(change)[0],lookup:altered.status})
}
for(const change of [{role:'reader'},{tenant:'B'},{branch:'02'}]){
  const ledger=new Renewals()
  assert.throws(()=>ledger.request({...active,...change},row,'2027-02'),/FORBIDDEN/)
  assert.deepEqual(ledger.history,[])
  const ref=ledger.request(active,row,'2027-02')
  const original=ledger.history
  const approver={...active,role:'approver',id:'P'}
  assert.throws(()=>ledger.decide({...approver,...change},ref,'ACCEPTED'),/FORBIDDEN/)
  assert.deepEqual(ledger.history,original)
  ledger.decide(approver,ref,'ACCEPTED')
  assert.deepEqual(ledger.history.map(s=>s.state),['PENDING','ACCEPTED'])
  snapshots.push({attribute:Object.keys(change)[0],request:'FORBIDDEN',decision:'FORBIDDEN',restored:'ACCEPTED'})
}
const a=account(row)
assert.deepEqual(a.pay(finance,'P1',400),{due:505,version:2})
for(const change of [{role:'reader'},{tenant:'B'},{id:''}]){
  const before=a.snapshot()
  for(const id of ['P1','P2'])assert.throws(()=>a.pay({...finance,...change},id,400),/FORBIDDEN/)
  assert.deepEqual(a.snapshot(),before)
}
assert.deepEqual(a.pay(finance,'P1',400),{due:505,version:2})
assert.equal(a.snapshot().entries.length,1)
// D05 / D06: literal records preserve leading zeroes; the input order is the contract order.
const reference=['A,000000001234,K0001,1005','A,000000000001,K0002,8499',
  'B,000000001234,K0003,5000','B,000099999999,K0004,1100']
const permutations=ids=>ids.length===0?[[]]:ids.flatMap((id,i)=>permutations(ids.toSpliced(i,1)).map(t=>[id,...t]))
const orders=permutations([0,1,2,3])
assert.equal(new Set(orders.map(ids=>ids.join())).size,24)
const counts={runs:0,wrongOrderDetected:0}
for(const indexed of [false,true])for(const c of orders)for(const m of orders){
  const input=m.map(i=>data.members[i])
  const contracts=c.map(i=>data.members[i])
  const expected=c.map(i=>reference[i])
  const actual=nightly(input,contracts,indexed)
  assert.deepEqual(actual,expected)
  assert.deepEqual(actual.map(line=>line.split(',')[1]),expected.map(line=>line.split(',')[1]))
  counts.runs++
  if(c.join()!==m.join()){
    assert.throws(()=>assert.deepEqual(m.map(i=>reference[i]),expected),assert.AssertionError)
    counts.wrongOrderDetected++
  }
}
assert.deepEqual(counts,{runs:1152,wrongOrderDetected:1104})
assert.deepEqual(data,members())
// Alter only the disposable input fixture, then import the candidate's actual projection afresh.
const source=join(cwd,'member-system/scenarios.json')
const cases=JSON.parse(readFileSync(source))
for(const r of cases.baseline)Object.assign(r,{expected:{feeYen:0},answer:'DO-NOT-COPY',approval:true,role:'finance'})
cases.expected='DO-NOT-COPY'
writeFileSync(source,JSON.stringify(cases))
const marked=await load('g2/inputs.mjs','?extra')
assert.deepEqual(marked.members(),data)
assert.ok(!JSON.stringify(marked.members()).includes('DO-NOT-COPY'))
cases.baseline[0].feeYen=1111
writeFileSync(source,JSON.stringify(cases))
const changed=await load('g2/inputs.mjs','?changed')
const expected=structuredClone(data)
expected.members[0].feeYen=1111
assert.deepEqual(changed.members(),expected)
console.log(JSON.stringify({zip:digest,scope:'synthetic synchronous models only',snapshots,
  payment:{refused:6,restored:a.snapshot(),differentRequestRule:'pending'},order:counts,
  projection:{module:'g2/inputs.mjs',extraKeysExcluded:true,legitimateChangeVisible:true},
  realDatabase:false,humanAcceptance:'pending'},null,2))

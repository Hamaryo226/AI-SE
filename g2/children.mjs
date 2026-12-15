import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
import {isDeepStrictEqual as equal} from 'node:util'
import {classify,observations} from '../cross-review/check.mjs'
import {lookupLegacy} from '../member-system/work/03-lookup/lookup.mjs'
import {NumberMap,Renewals} from '../ridge/lab/model.mjs'
import {run} from '../g1/run.mjs'
import {original} from '../g1/original.mjs'
import {members,clerk,finance} from './inputs.mjs'
import {account} from './account.mjs'
import {register,migrateLinks,submitAt,approval,bill,availability} from './local.mjs'

const reports=[]
function record(id,pairs,trial='default'){
  assert.equal(pairs.length,observations[id].length)
  const children=pairs.map(([actual,expected],i)=>({
    condition:observations[id][i],expected,actual,pass:equal(actual,expected)
  }))
  const passes=children.map(c=>c.pass)
  for(const i of passes.keys()){
    assert.equal(classify(id,passes.with(i,false)),'不合格')
    if(passes.every(Boolean)) assert.equal(classify(id,passes.with(i,null)),'未確認')
  }
  reports.push({id,trial,children,verdict:classify(id,passes)})
}
function errorOf(action){
  try {action();return null} catch(e){return e.message}
}

// Positive controls prevent blanket rejection from satisfying negative-only cases.
const valid=members(), links=[]
register(valid.members,'K0100',2000)
assert.equal(valid.members.at(-1).memberId,'000100000000')
assert.equal(valid.members.length,5)
migrateLinks(links,valid.mappings)
assert.equal(links.length,4)

record('T04',[['K0001',2000,'DUPLICATE_CONTRACT'],['K0100',-1,'BAD_AMOUNT'],['K0100',10000000000,'BAD_AMOUNT']]
  .map(([contract,fee,reason])=>{
    const rows=members().members
    const before=structuredClone(rows)
    const error=errorOf(()=>register(rows,contract,fee))
    return [{error,unchanged:equal(rows,before)},{error:reason,unchanged:true}]
  }))

record('T06',['legacyId','memberId'].map(field=>{
  const {mappings}=members(),target=[]
  mappings[1][field]=mappings[0][field]
  const error=errorOf(()=>migrateLinks(target,mappings))
  return [{error,committed:target.length},{error:'DUPLICATE_MAPPING',committed:0}]
}))

const old={mode:'legacy',number:'00001234'}
assert.equal(lookupLegacy(members(),clerk,old).status,200)
record('T08',[{...old,number:'0001234'},{...old,number:'００００１２３４'},
  {...old,number:12345678},{...old,number:''},{...old,tenant:'B'}].map(request=>{
  let reads=0
  const data=new Proxy(members(),{get(target,key){reads++;return target[key]}})
  const {status}=lookupLegacy(data,clerk,request)
  return [{status,reads},{status:400,reads:0}]
}))

const last='2027-01-31T23:59:59+09:00'
const ledger=new Renewals()
const denied=submitAt(ledger,members().members[0],'2027-02',last,'reader')
record('T12',[[lookupLegacy(members(),null,old).status,403],
  [{status:denied,updates:ledger.history.length},{status:403,updates:0}]])

const requests=new Renewals()
record('T16',[[submitAt(requests,members().members[0],'2027-02',last),201],
  [submitAt(requests,members().members[2],'2027-02','2027-02-01T00:00:00+09:00'),409]])

const row=members().members[0]
const race=approval(row,'C19',()=>{})
const barrier=Promise.withResolvers()
const pending=[['P','ACCEPTED'],['Q','RETURNED']].map(async ([by,state])=>{
  const {version}=race.snapshot().current
  await barrier.promise
  return {by,state,version,status:race.decide(by,state,version)}
})
barrier.resolve()
const replies=await Promise.all(pending)
const {current,audit}=race.snapshot()
const winners=replies.filter(r=>r.status===200)
record('T19',[
  [{versions:replies.map(r=>r.version),commits:winners.length},{versions:[1,1],commits:1}],
  [replies.filter(r=>r.status!==200).map(r=>r.status),[409]],
  [{current,audit}, {current:{ref:audit[0].ref,state:winners[0]?.state,version:2},
    audit:[{ref:audit[0].ref,state:'PENDING',version:1,correlationId:'C19',by:'C'},
      {ref:audit[0].ref,state:winners[0]?.state,version:2,correlationId:'C19',by:winners[0]?.by}]}]
])

const invoices=new Map()
const renewal=approval(row,'C23',()=>{})
const first={status:bill(invoices,row,renewal),count:invoices.size}
renewal.decide('P','ACCEPTED',1)
const attempts=[bill(invoices,row,renewal),bill(invoices,row,renewal)]
record('T23',[[first,{status:409,count:0}],[{attempts,count:invoices.size},{attempts:[201,409],count:1}]])

const a=account(row)
a.pay(finance,'P1',400)
const cancel=errorOf(()=>a.cancel())
const afterCancel=a.snapshot()
const over=errorOf(()=>a.pay(finance,'P2',506))
const partial={due:505,state:'ISSUED',entries:[{requestId:'P1',yen:400}]}
record('T25',[[cancel,'PAID_OR_PARTIAL'],[over,'PAYMENT_REJECTED'],[[afterCancel,a.snapshot()],[partial,partial]]])

const t28=run('T28')
const held=t28.prepared.filter(r=>r.state==='HOLD')
record('T28',[[t28.prepared.filter(r=>r.state==='READY'),original('T28').rows.slice(0,4)],
  [held.map(r=>[r.tenant,r.id]),[['A','123400001234']]],
  [held.map(r=>[r.reason,r.payload]),[['ID_MAP_REQUIRED',null]]]])
for(const trial of ['creation','preflight']){
  const r=run('T30',trial)
  record('T30',[[r.differences.map(d=>d.contract),['K0001','K0005']],
    [{stage:r.stage,starts:r.starts},{stage:trial,starts:[]}],[r.receipts,[]]],trial)
}

// Observe the private ledger directly in a separate in-memory module instance.
const instrumented=new URL('../ridge/lab/model.mjs?g2-count',import.meta.url).href
const counter=registerHooks({load(url,context,next){
  const module=next(url,context)
  if(url!==instrumented) return module
  return {...module,source:String(module.source).replace('export class ImportLedger {',
    'export class ImportLedger { get count(){return this.#records.size}')}
}})
const {ImportLedger}=await import(instrumented)
counter.deregister()
record('T35',['00001234000000100','00001234000000100X','888888880000001005'].map((line,i)=>{
  const receiver=new ImportLedger(new NumberMap(members().mappings))
  const initial=receiver.count
  const error=errorOf(()=>receiver.receive('A','R-01',line))
  // The same receipt ID must still accept a different valid line as a first receipt.
  const added=receiver.count-initial
  const probe=receiver.receive('A','R-01','000012340000001005').state
  return [{error,added,probe},{added:0,error:i===2?'ID_MAP_REQUIRED':'BAD_FIXED_WIDTH',probe:'RECEIVED'}]
}))

const saved=[]
const normal=approval(row,'C42',entry=>saved.push(entry))
assert.equal(normal.decide('P','ACCEPTED',1),200)
assert.equal(normal.snapshot().current.state,'ACCEPTED')
const failure=approval(row,'E42',entry=>{if(entry.version===2) throw Error('AUDIT_FAILED')})
const before=failure.snapshot()
const error=errorOf(()=>failure.decide('P','ACCEPTED',1))
record('T42',[[saved.map(e=>[e.correlationId,e.by,e.state]),[['C42','C','PENDING'],['C42','P','ACCEPTED']]],
  [{error,after:failure.snapshot()},{error:'AUDIT_FAILED',after:before}]])

const results=[28,29].map(total=>availability(Array.from({length:30},(_,i)=>({
  planned:i===0?10:0,unplanned:i===1?total-10:0
}))))
record('T48',[[results[0].met,true],[results[1].met,false],[results.map(r=>r.stopped),[28,29]]])
assert.deepEqual([...new Set(reports.map(r=>r.id))],Object.keys(observations))
assert.equal(Object.values(observations).flat().length,36)
console.log(JSON.stringify(reports,null,2))
assert.ok(reports.every(r=>r.verdict==='合格候補'))

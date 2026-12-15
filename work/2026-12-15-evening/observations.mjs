// Read-only M-02 audit. Never connect to a database, Office or a notification service.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {candidate,digest} from './candidate.mjs'
using tmp=mkdtempDisposableSync(join(tmpdir(),'AI-SE-observe-'))
const cwd=tmp.path
candidate(cwd)
const load=path=>import(pathToFileURL(join(cwd,path)))
const {fixture,migrate,issue}=await load('lab/model.mjs')
const {approval,bill}=await load('g2/local.mjs')
const sum=text=>createHash('sha256').update(text).digest('hex')
const reference=[
  ['A','01','00001234','000000001234',1005,'K0001'],
  ['A','02','00000001','000000000001',8499,'K0002'],
  ['B','01','00001234','000000001234',5000,'K0003'],
  ['B','02','99999999','000099999999',1100,'K0004']
]
const expected=reference.map(([tenant,branch,,memberId,feeYen,contract])=>({tenant,branch,memberId,feeYen,contract}))
const mappings=reference.map(([tenant,,legacyId,memberId])=>({tenant,legacyId,memberId}))
const cases={}
const hold='未検証'

// T21: test the standalone cutoff and check whether the actual billing path accepts the date.
const period='2027-02'
const boundaries=[]
for(const i of [0,2]){
  for(const day of [24,25,26]){
    if(day<=25){
      const invoice=issue(expected[i],period,day)
      assert.equal(invoice.total,i===0?905:4500)
      boundaries.push([expected[i].contract,day,invoice.total])
    }else{
      assert.throws(()=>issue(expected[i],period,day),/AFTER_CUTOFF/)
      boundaries.push([expected[i].contract,day,'AFTER_CUTOFF'])
    }
  }
}
const api=readFileSync(join(cwd,'g2/local.mjs'),'utf8')
const b=api.slice(api.indexOf('export function bill('),api.indexOf('export function availability'))
assert.match(b,/issue\(row,'2027-02',1\)/)
const ledger=new Map()
const approved=approval(expected[0],'B21',()=>{})
assert.equal(approved.decide('P','ACCEPTED',1),200)
assert.equal(bill(ledger,expected[0],approved),201)
assert.equal(ledger.size,1)
cases.T21={boundaries,adapterDay:1,adapterPeriod:period,adapterCutoff:hold,accountingNotification:hold,accountingDecision:'pending'}

// T38: hold the accepted checkpoint fingerprint outside the mutable candidate.
const source=fixture()
const first=migrate(source,null,2)
assert.deepEqual(first.rows,expected.slice(0,2))
assert.deepEqual(first.register,mappings.slice(0,2))
assert.equal(first.complete,false)
const packet={candidate:digest,generation:1,position:2,checkpoint:first}
const pin=sum(JSON.stringify(packet))
const guarded=(rows,bytes)=>{
  assert.equal(sum(bytes),pin,'CHECKPOINT_MISMATCH')
  const cp=JSON.parse(bytes)
  return migrate(rows,cp.checkpoint)
}
const resumed=guarded(source,JSON.stringify(packet))
assert.deepEqual(resumed.rows,expected)
assert.deepEqual(resumed.register,mappings)
assert.equal(resumed.complete,true)
assert.deepEqual(migrate(source,resumed),resumed)
assert.equal(resumed.rows.reduce((n,r)=>n+r.feeYen,0),15604)
const reject=[]
for(const [fault,mutate,code] of [
  ['fee',p=>p.checkpoint.rows[0].feeYen++,'BAD_CHECKPOINT'],
  ['mapping',p=>p.checkpoint.register[0].memberId='000000000001','BAD_CHECKPOINT'],
  ['complete',p=>p.checkpoint.complete=true,null],
  ['shortened',p=>{p.checkpoint.rows.pop();p.checkpoint.register.pop()},null],
  ['generation',p=>p.generation++,null],
  ['position',p=>p.position--,null],
  ['candidate',p=>p.candidate='previous',null]
]){
  const changed=structuredClone(packet)
  mutate(changed)
  if(code)assert.throws(()=>migrate(source,changed.checkpoint),new RegExp(code))
  else assert.deepEqual(migrate(source,changed.checkpoint),resumed)
  assert.throws(()=>guarded(source,JSON.stringify(changed)),/CHECKPOINT_MISMATCH/)
  reject.push({fault,model:code??(['complete','shortened'].includes(fault)?'accepted':'outside-model'),separateCheck:'rejected'})
}
for(const i of source.keys()){
  const changed=structuredClone(source)
  changed[i].feeYen++
  assert.throws(()=>guarded(changed,JSON.stringify(packet)),/SOURCE_CHANGED/)
}
cases.T38={acceptedFingerprint:pin,first:first.rows.length,final:resumed.rows.length,mappings:resumed.register.length,totalYen:15604,reject,sourceChangesRejected:4,database:hold}

// T42: in-memory audit persistence, including two independent requests for the same contract.
const events=[]
let fail=true
const a=approval(expected[0],'C42',e=>events.push(structuredClone(e)))
const f=approval(expected[0],'E42',e=>{
  if(e.version===2&&fail)throw Error('AUDIT_FAILED')
  events.push(structuredClone(e))
})
const before=f.snapshot()
assert.equal(a.decide('P','ACCEPTED',1),200)
assert.throws(()=>f.decide('P','ACCEPTED',1),/AUDIT_FAILED/)
assert.deepEqual(f.snapshot(),before)
assert.equal(events.length,3)
fail=false
assert.equal(f.decide('P','ACCEPTED',1),200)
assert.equal(f.decide('P','ACCEPTED',1),409)
for(const key of ['C42','E42']){
  const sequence=events.filter(e=>e.correlationId===key)
  assert.deepEqual(sequence.map(e=>[e.by,e.version,e.state]),[['C',1,'PENDING'],['P',2,'ACCEPTED']])
  assert.equal(sequence[0].ref,sequence[1].ref)
}
assert.equal(events.length,4)
assert.throws(()=>approval(expected[0],'F42',()=>{throw Error('AUDIT_FAILED')}),/AUDIT_FAILED/)
cases.T42={events,failedDecisionRetained:before.current.state,initialFailure:'AUDIT_FAILED',retry:200,stale:409,durableTransaction:hold}

// T51: inventory the bundled template only. The presence of markup cannot prove operability.
const vue=readFileSync(join(cwd,'lab/modern/Members.vue'),'utf8')
const tpl=vue.slice(vue.indexOf('<template>'))
assert.match(tpl,/<label for="member">/)
assert.match(tpl,/<input id="member"/)
assert.match(tpl,/row\.renew \? '可' : '不可'/)
assert.doesNotMatch(tpl,/<(?:button|form)\b|@submit\b|@click\b|type="submit"/i)
cases.T51={templateSHA256:sum(vue),scope:'lab/modern/Members.vue',queryLabel:true,renewalStatusText:true,submitControlInTemplate:false,operatingSystems:{windows:hold,macos:hold}}
console.log(JSON.stringify({digest,cases,scope:'local fixture and model checks only',externalCalls:0,accepted:false},null,2))

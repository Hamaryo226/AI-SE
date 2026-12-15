import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,writeFileSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {members,clerk,finance} from './inputs.mjs'
import {injected} from './inject.mjs'
const {rawTrials}=await import('../ridge/tools/hook-coverage.mjs')
const {lookupLegacy}=await import('../member-system/work/03-lookup/lookup.mjs')
const {account}=await import('./account.mjs')
assert.equal(injected,Boolean(process.env.G2_FAULT))

test('hook',()=>{
  const measured=[]
  for(const product of ['claude','codex','copilot']){
    using dir=mkdtempDisposableSync(join(tmpdir(),'G2-hook-'))
    writeFileSync(join(dir.path,'draft.json'),'')
    const rows=rawTrials(product,realpathSync(dir.path))
    measured.push([product,...rows.filter(r=>['normal-allow','normal-deny'].includes(r.id))
      .map(r=>[r.id,r.gate,r.started,r.succeeded])])
  }
  console.log('hook',JSON.stringify(measured))
  assert.deepEqual(measured,['claude','codex','copilot'].map(p=>
    [p,['normal-allow','permit',1,1],['normal-deny','hook',0,0]]))
})

test('lookup',()=>{
  const measured=['A','B'].map(tenant=>{
    const session={...clerk,tenant}
    const result=lookupLegacy(members(),session,{mode:'legacy',number:'00001234'})
    assert.equal(result.status,200)
    assert.equal(result.body.id,'000000001234')
    return result.getContract(session,result.body.id)
  })
  console.log('lookup',JSON.stringify(measured))
  assert.deepEqual(measured,[
    {status:200,body:{memberId:'000000001234',contract:'K0001',feeYen:1005}},
    {status:200,body:{memberId:'000000001234',contract:'K0003',feeYen:5000}}])
})

test('payment',()=>{
  const a=account(members().members[0])
  const first=a.pay(finance,'P1',400)
  const replay=a.pay(finance,'P1',400)
  const after=a.snapshot()
  console.log('payment',JSON.stringify({first,replay,after}))
  assert.deepEqual(first,{due:505,version:2})
  assert.deepEqual(after,{due:505,state:'ISSUED',entries:[{requestId:'P1',yen:400}]})
  assert.deepEqual(replay,first)
  assert.throws(()=>a.pay(finance,'P1',401),/CONFLICT/)
  assert.deepEqual(a.snapshot(),after)
  assert.deepEqual(a.pay(finance,'P2',505),{due:0,version:3})
  assert.equal(a.snapshot().state,'PAID')
})

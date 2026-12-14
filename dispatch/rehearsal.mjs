import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempDisposableSync,realpathSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {live,expected,alter,faults} from './fixture.mjs'
import {compareDay} from './day.mjs'
import {start,status,claim,resume,reconcile,simulateRefusal} from './journal.mjs'

export function temp(){
  return mkdtempDisposableSync(join(realpathSync(tmpdir()),'AI-SE-DC18-'))
}
export const worker=join(import.meta.dirname,'worker.mjs')
function restart(path,where,code){
  const child=spawnSync(process.execPath,[worker,where,path],{encoding:'utf8',timeout:30000})
  assert.equal(child.status,code,child.error?.message||child.stderr)
  return child.stdout
}

export function crashRecovery(where){
  using area=temp()
  const dir=area.path
  restart(dir,where,73)
  const before=status(dir)
  const after=JSON.parse(restart(dir,'resume',0))
  assert.deepEqual(JSON.parse(restart(dir,'resume',0)),after)
  assert.equal(before.rows[0].phase,{freeze:'READY',intent:'UNKNOWN',receipt:'ACCEPTED',ack:'SENT'}[where])
  assert.equal(after.rows[0].phase,{freeze:'READY',intent:'UNKNOWN',receipt:'SENT',ack:'SENT'}[where])
  assert.equal(after.received,before.received)
  if(where==='intent'){
    assert.throws(()=>claim(dir,'A',live),/NOT_ELIGIBLE/)
    assert.throws(()=>claim(dir,'A',live,'reviewed-simulation'),/NOT_ELIGIBLE/)
    assert.equal(simulateRefusal(dir,'A',1).phase,'RETRY_REVIEW')
    assert.equal(claim(dir,'A',live,'reviewed-simulation').receive().phase,'ACCEPTED')
    reconcile(dir,'A',2)
  }else if(where==='freeze'){
    claim(dir,'A',live).receive()
    reconcile(dir,'A',1)
  }
  claim(dir,'B',live).receive()
  reconcile(dir,'B',1)
  const final=JSON.parse(restart(dir,'resume',0))
  assert.equal(final.received,6)
  assert.equal(final.held,1)
  assert.ok(final.rows.every(r=>r.phase==='SENT'))
  return {where,before,after,final}
}

export function drill(fault){
  assert.equal(fault.result,'stop')
  using area=temp()
  const dir=area.path
  let sample=alter(fault)
  const get=()=>sample
  function stops(action){
    try{action()}catch(error){
      assert.match(error.message,/^(BAD_ID|BAD_TENANT_OR_BRANCH|BAD_AMOUNT|BAD_MAPPING|DUPLICATE_IDENTITY|DUPLICATE_MAPPING|WRONG_OWNER|SCHEDULE_DIFF|MISSING_LINK|NOT_NEW)$/)
      return error.message
    }
    throw Error('MISSED '+fault.id)
  }
  const freeze=stops(()=>start(dir,get))
  start(dir,live)
  const retry=stops(()=>resume(dir,get))
  const beforeClaim=stops(()=>claim(dir,'A',get))
  sample=live()
  const handle=claim(dir,'A',get)
  sample=alter(fault)
  const beforeReceipt=stops(()=>handle.receive())
  assert.equal(status(dir).received,0)
  assert.equal(status(dir).rows[0].phase,'UNKNOWN')
  assert.equal(status(dir).rows[1].phase,'READY')
  return {id:fault.id,freeze,retry,beforeClaim,beforeReceipt,received:0}
}

export function report(){
  const plan=compareDay(live(),expected())
  return {scope:'synthetic',day:plan.day,generation:plan.generation,totals:plan.totals,
    faults:faults.map(drill),restarts:['freeze','intent','receipt','ack'].map(crashRecovery),
    externalTransfers:0,realRecovery:'not-tested',approval:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(report(),null,2))

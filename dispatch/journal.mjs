// Local exercise. Each directory is a new isolated rehearsal with two fixed
// tenants. An outcome is the simulated receiver's durable decision, NOT an
// assertion that a network transfer or external approval has taken place.
import {readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {controlBytes,parseJson} from '../src/policy.mjs'
import {compareDay,hash,packets,requireRule} from './day.mjs'
import {expected} from './fixture.mjs'

const bytes=record=>Buffer.from(JSON.stringify(record)+'\n')
const plan=expected()
const groups=packets(plan)
const freeze={scope:'DC18-SYNTHETIC',plan}
const file='frozen.json'
const limit=2

function root(dir){
  const path=resolve(dir)
  requireRule(realpathSync(path)===path,'WORKSPACE_ALIAS')
  return path
}

// A torn or empty file is never "no file". Readers block until inspected.
// O_EXCL elects one worker. Conflicts, including partial writes, are retained.
function create(dir,key,value){
  try{
    writeFileSync(join(root(dir),key),bytes(value),{flag:'wx',mode:0o600,flush:true})
    return true
  }catch(error){
    if(error.code==='EEXIST')return false
    throw error
  }
}
function runId(dir){
  const data=controlBytes(join(root(dir),file),65536)
  requireRule(data,'NO_FREEZE')
  let id
  try{id=parseJson(data).run}catch{}
  requireRule(typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)&&
    data.equals(bytes({...freeze,run:id})),'DAMAGED_RECORD')
  return id
}
function events(group,n,run){
  const tenant=group.tenant
  const identity={run,day:group.day,generation:group.generation,tenant,reference:hash(group),attempt:n}
  const prefix=tenant+'-'+n+'-'
  return {
    intentKey:prefix+'intent.json',intent:{...identity,phase:'INTENT'},
    receiverKey:prefix+'receiver.json',outcomeKey:prefix+'outcome.json',
    accepted:{...identity,decision:'ACCEPTED',packet:group},
    refused:{...identity,decision:'NOT_ACCEPTED'},
    ackKey:prefix+'ack.json',ack:{...identity,phase:'SENT'}
  }
}

function inspect(dir,run=runId(dir)){
  const path=root(dir)
  const keys=readdirSync(path).sort()
  const remaining=new Set(keys)
  function take(key,...choices){
    if(!remaining.delete(key))return null
    const value=controlBytes(join(path,key),65536)
    const match=choices.find(option=>value?.equals(bytes(option)))
    requireRule(match,'DAMAGED_RECORD')
    return match
  }
  requireRule(runId(path)===run,'STALE_RUN')
  requireRule(take(file,{...freeze,run}),'NO_FREEZE')
  const status=[]
  for(const group of groups.values()){
    let phase='READY',attempt=1
    for(let i=1;i<=limit;i++){
      const e=events(group,i,run)
      if(!take(e.intentKey,e.intent))break
      attempt=i
      const outcome=take(e.receiverKey,e.accepted,e.refused)
      const copy=take(e.outcomeKey,e.accepted,e.refused)
      requireRule(!copy||copy===outcome,'CONFLICTING_RECEIPT')
      if(!outcome){phase='UNKNOWN';break}
      if(outcome===e.accepted){
        phase=take(e.ackKey,e.ack)?'SENT':'ACCEPTED'
        requireRule(phase!=='SENT'||copy,'MISSING_COPY')
        break
      }
      phase=i===limit?'EXHAUSTED':'RETRY_REVIEW'
    }
    status.push({tenant:group.tenant,phase,attempt,records:group.lines.length})
  }
  requireRule(!remaining.size,'ORPHAN_RECORD')
  requireRule(runId(path)===run&&JSON.stringify(keys)===JSON.stringify(readdirSync(path).sort()),'CONCURRENT_CHANGE')
  return status
}

export function status(dir){
  const rows=inspect(dir)
  const received=rows.filter(r=>['ACCEPTED','SENT'].includes(r.phase))
  return {rows,held:plan.rows.filter(r=>r.state==='HOLD').length,
    received:received.reduce((sum,r)=>sum+r.records,0),approval:'none'}
}
function state(dir,tenant,run){
  requireRule(groups.has(tenant),'BAD_TENANT')
  return inspect(dir,run).find(r=>r.tenant===tenant)
}

// A freeze is explicit and will never recreate a lost plan on restart.
export function start(dir,sample){
  requireRule(readdirSync(root(dir)).length===0,'NOT_EMPTY')
  compareDay(sample(),plan)
  requireRule(create(dir,file,{...freeze,run:randomUUID()}),'NOT_EMPTY')
  return status(dir)
}

export function resume(dir,sample){
  compareDay(sample(),plan)
  return status(dir)
}

// This one-use handle belongs to the worker that won the durable claim.
// No handle can be reconstructed after a crash. Recovery reads the receiver
// slot instead of replaying the intent.
export function claim(dir,tenant,sample,kind='initial'){
  const run=runId(dir)
  const current=state(dir,tenant,run)
  const retry=kind==='reviewed-simulation'
  requireRule(retry||kind==='initial','INVALID_ACTION')
  requireRule(current.phase===(retry?'RETRY_REVIEW':'READY'),'NOT_ELIGIBLE')
  const n=retry?current.attempt+1:1
  const group=groups.get(tenant)
  const e=events(group,n,run)
  compareDay(sample(),plan)
  requireRule(state(dir,tenant,run).phase===current.phase,'NOT_ELIGIBLE')
  requireRule(create(dir,e.intentKey,e.intent),'ALREADY_CLAIMED')
  let open=true
  return {
    attempt:n,
    receive(){
      requireRule(open,'CLOSED')
      open=false
      const live=state(dir,tenant,run)
      requireRule(live.phase==='UNKNOWN'&&live.attempt===n,'STALE_ATTEMPT')
      const observed=compareDay(sample(),plan)
      const currentGroup=packets(observed).get(tenant)
      requireRule(hash(group)===hash(currentGroup),'ROUTE_CHANGED')
      const latest=state(dir,tenant,run)
      requireRule(latest.phase==='UNKNOWN'&&latest.attempt===n,'STALE_ATTEMPT')
      requireRule(create(dir,e.receiverKey,e.accepted),'OUTCOME_EXISTS')
      create(dir,e.outcomeKey,e.accepted)
      return state(dir,tenant,run)
    }
  }
}

// Simulates the receiver irrevocably closing a specific ticket with zero
// rows. Timeouts, missing replies and a sender's own log cannot do this.
// The same exclusive decision slot prevents late acceptance after closure.
export function simulateRefusal(dir,tenant,attempt){
  const run=runId(dir)
  const current=state(dir,tenant,run)
  requireRule(current.phase==='UNKNOWN'&&current.attempt===attempt,'NOT_UNKNOWN')
  const e=events(groups.get(tenant),attempt,run)
  requireRule(create(dir,e.receiverKey,e.refused),'OUTCOME_EXISTS')
  create(dir,e.outcomeKey,e.refused)
  return state(dir,tenant,run)
}

// Preserve a known receipt even if master data subsequently changed. No
// new transfer is performed and an old reply cannot acknowledge a new try.
export function reconcile(dir,tenant,attempt){
  const run=runId(dir)
  const current=state(dir,tenant,run)
  requireRule(current.attempt===attempt&&['ACCEPTED','SENT'].includes(current.phase),'NO_RECEIPT')
  const e=events(groups.get(tenant),attempt,run)
  if(current.phase==='ACCEPTED'){
    create(dir,e.outcomeKey,e.accepted)
    state(dir,tenant,run)
    create(dir,e.ackKey,e.ack)
  }
  return state(dir,tenant,run)
}

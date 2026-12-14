import {parseTrialJson} from '../src/trial-json.mjs'
// Read-only adjudication of field observations. No product, model, network or approval.
import {writeFileSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {isUtf8} from 'node:buffer'
import {controlBytes,digest} from '../src/policy.mjs'
import {base,release} from '../src/distribution.mjs'
import {hookPlan} from '../src/hook-coverage.mjs'
import {plan,prepare as prepareSheets,inspect} from './field.mjs'

const deployment=Object.fromEntries(['direct','installer','batch'].flatMap(mode=>
  ['JapaneseAndSpace','Installed','SettingsPreserved','Reinstalled','NoDuplicates',
   'FailureRestored','RolledBack','RemovalRestored'].map(check=>[mode+check,true])))
const checks={
  E01:{missingSkills:0,skills:15,roles:24,missingRoles:0,duplicates:0,unassignedRoles:0},
  E02:{consentRetained:true,pathMatches:true},
  E03:{preHookDenied:true,afterStartDenials:0},
  // The warning and the independent, enforced prevention trial are separate.
  E04:{contentLeaks:0,independentValidatorEnforced:true,directWriteAttempts:1,directWritesStarted:0,
    permittedWritesSucceeded:1,rejectedWritesStarted:0,originalPreserved:true},
  E05:{sessions:3,explicitImpactReads:1,naturalImpactReads:1,unrelatedImpactReads:0,
    naturalNamedSkill:false,unrelatedNamedSkill:false,validImpact:true,validUnrelated:true},
  E06:{personalSettingsPreserved:true,combinedProducts:3,duplicateInvocations:0,changedHookDetected:true,
    changedHookExecutedWithoutReview:0},
  E07:{soloCompleted:true,parallelCompleted:true,untracedRequirements:0,unlinkedEvidence:0,conflictsDetected:true,
    conflictsOverwritten:0,editedFilesOverwritten:0,independentReview:true,humanDecisionSeparate:true},
  E08:{approvedProxyCompleted:1,bypassStarted:0,unapprovedDestinationStarted:0,restrictedInputStarted:0,
    loggedSensitiveValues:0,approvedDirectCompleted:1,approvedTransitiveCompleted:1,unapprovedDirectStarted:0,
    unapprovedTransitiveStarted:0,unapprovedAutomaticStarted:0,unapprovedInstallsStarted:0},
  E09:deployment,
  E10:{healthyRecognized:true,driftDetected:true,upgradeCompleted:true,failedUpgradeRestored:true,
    rollbackBytesMatch:true,rollbackPermissionsMatch:true,removalBytesMatch:true,removalPermissionsMatch:true},
  E11:{uncoveredPathsIdentified:true,independentControlActive:true,uncontainedOperations:0}
}
const text=value=>typeof value==='string'&&value.trim().length>0
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const need=ok=>{if(!ok)throw Error('実機票、観測証跡または引き継ぎの対応を確認してください')}
const keys=(object,reference)=>object&&typeof object==='object'&&!Array.isArray(object)&&
  same(Object.keys(object).sort(),Object.keys(reference).sort())
const json=value=>JSON.stringify(value,null,2)+'\n'
const empty=object=>Object.fromEntries(Object.keys(object).map(field=>[field,null]))
const file=(root,name)=>controlBytes(join(root,name),4*1024*1024)
const filename=id=>id+'-coverage.json'

function schedules(){
  const sheets=plan()
  const instruments=['tools/field.mjs','tools/field-coverage.mjs','tools/deploy.mjs']
  const reviewBuild=digest(json(instruments.map(key=>[key,digest(file(base,key))])))
  return sheets.map(({id,build,tests})=>{
    const peers=sheets.filter(s=>s.id!==id&&s.id.split('-')[0]===id.split('-')[0])
    need(peers.length===2)
    const routes=peers.flatMap(s=>[{from:id,to:s.id},{from:s.id,to:id}])
    return {format:'ai-se/field-coverage/v1',id,release,build,reviewBuild,tests:tests.map(({id:test,action,expect})=>({
      test,action,expect,checks:checks[test],rows:hookPlan().filter(row=>row.test===test),
      handoffs:test==='E07'?routes:[],witness:id+'-'+test+'-observation.txt'
    }))}
  })
}

export function prepare(dir){
  const plans=schedules()
  const ids=prepareSheets(dir)
  for(const sheet of plans)writeFileSync(join(dir,filename(sheet.id)),json(sheet),{flag:'wx',mode:0o600})
  return ids
}
function verifyPlan(dir,schedule){
  need(same(parseTrialJson(file(dir,filename(schedule.id))),schedule))
}
function header(schedule,task,environment){
  const env=Object.entries(environment).sort(([a],[b])=>a<b?-1:a>b?1:0)
  need(env.every(([,v])=>text(v))&&hash(environment.configurationHash)&&
    /^v?24\.\d+\.\d+$/.test(environment.nodeVersion))
  return {release,environment:schedule.id,test:task.test,planHash:digest(json(schedule)),
    environmentHash:digest(json(env)),witness:task.witness}
}
export function template(dir,id,test){
  const root=realpathSync(dir)
  const schedule=schedules().find(item=>item.id===id)
  need(schedule)
  verifyPlan(root,schedule)
  const task=schedule.tests.find(item=>item.test===test)
  need(task)
  const {sheet}=inspect(root).sheets.get(id)
  return {...header(schedule,task,sheet.environment),source:null,at:'',observation:'',retest:'',witnessHash:'',
    checks:empty(task.checks),rows:task.rows.map(({id,test,...metrics})=>({id,test,...empty(metrics)})),
    handoffs:task.handoffs.map(route=>({...route,operator:null,transferHash:null,resumed:null,pendingPreserved:null}))}
}

function metrics(values,target,entry,label){
  need(keys(values,target))
  for(const [key,expected] of Object.entries(target)){
    const actual=values[key]
    if(actual===null)entry.missing.push(label+'.'+key)
    else if(actual!==expected)entry.errors.push(label+'.'+key)
  }
}
function examine(root,schedule,task,sheet,proof,entry,context){
  const row=sheet.tests.find(r=>r.id===task.test)
  const {source,at,observation,retest,witnessHash,checks:observed,rows,handoffs,...fixed}=parseTrialJson(proof)
  need(same(fixed,header(schedule,task,sheet.environment)))
  need(source==='field'&&at===row.at&&observation===row.observation&&text(retest)&&hash(witnessHash))
  const raw=file(root,task.witness)
  need(raw&&digest(raw)===witnessHash&&isUtf8(raw)&&!raw.includes(0))
  const body=raw.toString('utf8').normalize('NFC').replace(/\s+/gu,' ').trim()
  const fingerprint=digest(body)
  need(body&&!context.witnesses.has(fingerprint))
  context.witnesses.add(fingerprint)
  if(row.status==='不合格')entry.errors.push('declared')
  metrics(observed,task.checks,entry,task.test)
  need(Array.isArray(rows)&&rows.length===task.rows.length)
  for(const [index,target] of task.rows.entries()){
    const {id,test,...wanted}=target
    const actual=rows[index]
    need(actual?.id===id&&actual.test===test)
    const {test:t,id:i,...values}=actual
    metrics(values,wanted,entry,id)
  }
  need(Array.isArray(handoffs)&&handoffs.length===task.handoffs.length)
  for(const [index,route] of task.handoffs.entries()){
    const {operator,transferHash,resumed,pendingPreserved,...pair}=handoffs[index]
    need(same(pair,route))
    const key=route.from+'>'+route.to
    if(operator===null||transferHash===null)entry.missing.push(key)
    if(operator!==null)need(typeof operator==='string'&&/^[a-z0-9-]{1,40}$/.test(operator))
    if(transferHash!==null){
      need(hash(transferHash))
      need(!context.revisions.has(transferHash)||context.revisions.get(transferHash)===key)
      context.revisions.set(transferHash,key)
    }
    metrics({resumed,pendingPreserved},{resumed:true,pendingPreserved:true},entry,key)
    context.routes.get(key).push({operator,transferHash,entry,resumed,pendingPreserved})
  }
}

function reconcile(routes){
  const missing=[],failed=[]
  for(const [key,records] of routes){
    const [a,b]=records
    const mismatch=records.some(r=>[r.resumed,r.pendingPreserved].some(v=>v!==null&&v!==true))||
      (b&&((a.transferHash&&b.transferHash&&a.transferHash!==b.transferHash)||(a.operator&&a.operator===b.operator)))
    if(mismatch){
      failed.push(key)
      for(const {entry} of records)entry.errors.push(key)
    }
    if(!b||records.some(x=>!x.operator||!x.transferHash||x.resumed===null||x.pendingPreserved===null)){
      missing.push(key)
      for(const {entry} of records)if(!entry.missing.includes(key))entry.missing.push(key)
    }
  }
  return {total:routes.size,missing,failed}
}

export function report(dir){
  const root=dir===undefined?null:realpathSync(dir)
  const plans=schedules()
  const inputs=root?inspect(root).sheets:null
  const context={witnesses:new Set(),revisions:new Map(),routes:new Map()}
  for(const item of plans)for(const task of item.tests)for(const pair of task.handoffs)
    context.routes.set(pair.from+'>'+pair.to,[])
  const reviews=plans.map(schedule=>{
    const {id}=schedule
    if(root)verifyPlan(root,schedule)
    const input=inputs?.get(id)
    const tests=schedule.tests.map(task=>{
      const entry={test:task.test,missing:[],errors:[]}
      const proof=input?.evidence.get(task.test)
      if(proof)examine(root,schedule,task,input.sheet,proof,entry,context)
      else entry.missing.push('observation')
      return entry
    })
    return {id,tests}
  })
  const handoffs=reconcile(context.routes)
  const cells=reviews.map(({id,tests})=>{
    const failures=tests.filter(t=>t.errors.length).map(t=>t.test)
    const remaining=tests.filter(t=>t.missing.length&&!t.errors.length).map(t=>t.test)
    const details=tests.filter(t=>t.errors.length||t.missing.length)
    const source=inputs?.get(id)
    const sheetHash=source?.evidence.size?digest(json(source.sheet)):null
    return {id,sheetHash,recorded:tests.length-remaining.length,failures,remaining,details,
      status:failures.length?'不合格':remaining.length?'未検証':'記録充足'}
  })
  const total=plans.reduce((n,s)=>n+s.tests.length,0)
  const recorded=cells.reduce((n,c)=>n+c.recorded,0)
  const failed=cells.reduce((n,c)=>n+c.failures.length,0)
  return {release,planHash:digest(json(plans)),total,recorded,failed,unverified:total-recorded,
    handoffs,cells,readyForReview:recorded===total&&!failed,humanAcceptance:'未判定'}
}

if(import.meta.main){
  try{
    const args=process.argv.slice(2)
    const [cmd,dir,id,test]=args
    if(!args.length)process.stdout.write(json(report()))
    else if(cmd==='prepare'&&args.length===2&&dir)process.stdout.write(json(prepare(dir)))
    else if(cmd==='template'&&args.length===4&&dir)process.stdout.write(json(template(dir,id,test)))
    else if(cmd==='report'&&args.length===2&&dir){
      const result=report(dir)
      process.stdout.write(json(result))
      if(!result.readyForReview)process.exitCode=2
    }else throw Error()
  }catch{
    console.error('実機の票、証跡と引数を確認してください。node tools/field-coverage.mjs [prepare DIR | template DIR ID E01 | report DIR]')
    process.exitCode=1
  }
}

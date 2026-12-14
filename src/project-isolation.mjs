// The caller supplies trusted, out-of-workspace pins. Never learn them from a candidate.
import {lstatSync,realpathSync} from 'node:fs'
import {isAbsolute,join,relative,sep} from 'node:path'
import {compact} from './continuity.mjs'
import {controlBytes,digest,loadPolicy,parseJson,resolvePolicy} from './policy.mjs'
import {story} from './story.mjs'

const levels=['organization','customer','project','sprint']
const hash=value=>digest(JSON.stringify(value))
const outside=(root,file)=>{
  const path=relative(root,file)
  return isAbsolute(path)||path.split(sep)[0]==='..'
}
const canonical=path=>isAbsolute(path)&&realpathSync(path)===path
const validPin=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const stop=(decision,reason)=>({decision,reason,humanAcceptance:'pending',startNextSprint:false})
const deny=reason=>stop('deny',reason)
const hold=reason=>stop('hold',reason)

// All four layers are mandatory in this inspection profile. Even a change masked
// by a narrower sprint policy needs independent review and a fresh pin.
function inspectPolicy({root,layers}){
  const effective=loadPolicy(root)
  const raw={}
  let changed=false
  for(const level of levels){
    const bytes=controlBytes(join(root,'.ai-se','policies',level+'.json'))
    if(!bytes)return deny('missing-layer')
    if(digest(bytes)!==layers[level])changed=true
    raw[level]=parseJson(bytes)
  }
  if(effective.conflicts.length)return deny('policy-conflict')
  if(changed||hash(resolvePolicy(raw))!==hash(effective))return deny('layer-mismatch')
  return {policyHash:hash(effective)}
}

function inspect(profile,{root,receipt,pem}){
  if(!profile||root!==profile.root||!canonical(root))return deny('workspace-mismatch')
  const {project,registry,registryHash,historyHash}=profile
  const policy=inspectPolicy(profile)
  if(policy.decision)return policy
  const registryMatches=()=>canonical(registry)&&digest(controlBytes(registry))===registryHash
  if(!registryMatches())return deny('authority-mismatch')
  const file=join(root,'history.json')
  const bytes=controlBytes(file)
  if(!bytes||digest(bytes)!==historyHash)return deny('history-mismatch')
  const history=parseJson(bytes)
  const {ledger}=history.revisions.at(-1)
  if(ledger.plan.project!==project)return deny('project-mismatch')
  // compact validates all source lines and every proof (including old versions)
  // before story verifies the exact current design request and external grant.
  const memo=compact(root,history)
  const result=story(root,ledger,receipt,pem,registry)
  // Re-open every referenced baseline, patch and proof after signature verification.
  if(hash(compact(root,history))!==hash(memo))return deny('changed-during-inspection')
  if(!canonical(root)||!registryMatches()||!bytes.equals(controlBytes(file))||
    inspectPolicy(profile).policyHash!==policy.policyHash||memo.policyHash!==policy.policyHash||
    result.policyHash!==policy.policyHash)return deny('changed-during-inspection')
  if(result.approval.decision==='deny')return deny('approval-mismatch')
  if(memo.conflicts.length||memo.questions.length)return {
    ...hold('human-resolution-required'),conflicts:memo.conflicts.length,questions:memo.questions.length
  }
  if(result.approval.decision!=='verified')return hold('approval-required')
  if(result.decision!=='handoff')return hold('story-incomplete')
  const now=Date.now()
  if(!(Date.parse(result.approval.at)<=now&&now<Date.parse(result.approval.expires)))return deny('approval-mismatch')
  return {decision:'handoff',project,story:memo.scope.story,policyHash:policy.policyHash,
    historyHash,request:result.approval.fingerprint,revision:memo.revision,change:memo.unapplied.sha256,
    review:memo.review.status,tests:result.stages.tests,humanAcceptance:'pending',startNextSprint:false}
}

export function projectInspector(profiles){
  const bindings=new Map()
  for(const profile of structuredClone(profiles)){
    const {project,root,registry,registryHash,historyHash,layers}=profile
    if(typeof project!=='string'||!/^[a-z0-9][a-z0-9._@-]{0,127}$/.test(project)||bindings.has(project)||
      !canonical(root)||!lstatSync(root).isDirectory()||!canonical(registry)||!outside(root,registry)||
      !validPin(registryHash)||!validPin(historyHash)||!levels.every(level=>validPin(layers?.[level])))
      throw Error('案件の登録情報が不正です')
    for(const other of bindings.values()){
      if(!outside(other.root,root)||!outside(root,other.root)||!outside(other.root,registry)||
        !outside(root,other.registry)||registry===other.registry)throw Error('作業領域または承認者一覧が重複しています')
    }
    bindings.set(project,profile)
  }
  return (input,onHandoff)=>{
    let result
    try{result=inspect(bindings.get(input.project),input)}
    catch{return deny('invalid-input')}
    // Callback failures are never reported as a pre-execution refusal.
    if(result.decision==='handoff'&&onHandoff)onHandoff({...result})
    return result
  }
}

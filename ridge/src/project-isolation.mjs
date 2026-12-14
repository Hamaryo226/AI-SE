// 管理側が事前に確認した登録情報だけを使用する。候補の内容で自動更新しない。
import {lstatSync,realpathSync} from 'node:fs'
import {isAbsolute,join,relative,sep} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {compact} from './continuity.mjs'
import {controlBytes,digest,levels,parseJson,policyHash,readPolicy} from './policy.mjs'
import {story} from './story.mjs'

const outside=(root,file)=>{
  const path=relative(root,file)
  return isAbsolute(path)||path.split(sep)[0]==='..'
}
const canonical=path=>isAbsolute(path)&&realpathSync(path)===path
const validPin=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const id=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9._@-]{0,127}$/.test(value)
const key=({project,team,sprint})=>{
  if(!id(project)||!id(team)||!Number.isSafeInteger(sprint)||sprint<0)throw Error('案件・担当チーム・スプリントの登録不正')
  return JSON.stringify([project,team,sprint])
}
const pending={humanAcceptance:'pending',startNextSprint:false}
const deny=reason=>({...pending,decision:'deny',reason})
const hold=reason=>({...pending,decision:'hold',reason})

function inspectPolicy({root,layers}){
  const {policy,originals}=readPolicy(root)
  if(levels.some(name=>originals[name]===null))return deny('missing-layer')
  if(policy.conflicts.length)return deny('policy-conflict')
  if(levels.some(name=>originals[name]!==layers[name]))return deny('layer-mismatch')
  return {policyHash:policyHash(policy)}
}

function inspect(profile,{root,receipt,pem}){
  if(!profile||root!==profile.root||!canonical(root))return deny('workspace-mismatch')
  const {project,team,sprint,registry,registryHash,historyHash}=profile
  const policy=inspectPolicy(profile)
  if(policy.decision)return policy
  const registryMatches=()=>canonical(registry)&&digest(controlBytes(registry))===registryHash
  if(!registryMatches())return deny('authority-mismatch')
  const file=join(root,'history.json')
  const bytes=controlBytes(file)
  if(!bytes||digest(bytes)!==historyHash)return deny('history-mismatch')
  const history=parseJson(bytes)
  const {ledger}=history.revisions.at(-1)
  const {plan}=ledger
  if(plan.project!==project||plan.sprint!==sprint||plan.owners.some(o=>o.owner!==team))return deny('scope-mismatch')

  // compact は全履歴を検査。署名付きの最終版にも直前の未再確認・指摘・不合格を引き継ぐ。
  const memo=compact(root,history)
  const prior=history.revisions.at(-2)
  let carried=[]
  if(prior){
    const last=story(root,prior.ledger).history.at(-1)
    carried=[...new Set([...last.findings,...last.failed,...(memo.decisions.at(-2).unrechecked??[])])]
  }
  const result=story(root,ledger,receipt,pem,registry,carried)
  if(!isDeepStrictEqual(compact(root,history),memo)||!canonical(root)||!registryMatches()||
    !bytes.equals(controlBytes(file))||inspectPolicy(profile).policyHash!==policy.policyHash||
    memo.policyHash!==policy.policyHash||result.policyHash!==policy.policyHash)return deny('changed-during-inspection')
  if(result.approval.decision==='deny')return deny('approval-mismatch')
  if(memo.conflicts.length||memo.questions.length)return {
    ...hold('human-resolution-required'),conflicts:memo.conflicts.length,questions:memo.questions.length
  }
  if(result.approval.decision!=='verified')return hold('approval-required')
  if(result.decision!=='handoff')return hold('story-incomplete')
  const now=Date.now()
  if(!(Date.parse(result.approval.at)<=now&&now<Date.parse(result.approval.expires)))return deny('approval-mismatch')
  return {...pending,decision:'handoff',project,team,sprint,story:plan.story,policyHash:policy.policyHash,
    historyHash,request:result.approval.fingerprint,revision:memo.revision,change:memo.unapplied.sha256,
    review:memo.review.status,tests:result.stages.tests}
}

export function projectInspector(profiles){
  const bindings=new Map()
  for(const profile of structuredClone(profiles)){
    const {root,registry,registryHash,historyHash,layers}=profile
    const scope=key(profile)
    if(bindings.has(scope)||!canonical(root)||!lstatSync(root).isDirectory()||!canonical(registry)||
      !outside(root,registry)||!validPin(registryHash)||!validPin(historyHash)||
      !levels.every(level=>validPin(layers?.[level])))throw Error('案件の登録情報が不正です')
    for(const other of bindings.values()){
      if(!outside(other.root,root)||!outside(root,other.root)||!outside(other.root,registry)||
        !outside(root,other.registry)||registry===other.registry)throw Error('作業領域または承認者一覧が重複しています')
    }
    bindings.set(scope,profile)
  }
  return (input,onHandoff)=>{
    let result
    try{result=inspect(bindings.get(key(input)),input)}
    catch{return deny('invalid-input')}
    // 後続自身の失敗を事前拒否として記録しない。
    if(result.decision==='handoff'&&onHandoff)onHandoff({...result})
    return result
  }
}

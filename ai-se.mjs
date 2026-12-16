#!/usr/bin/env node
import { readFileSync,writeFileSync } from 'node:fs'
import { deploy, deployPreview, doctor, fleet, release, standalone } from './src/distribution.mjs'
import { read,digest } from './src/policy.mjs'
import { checkRequest,keyFingerprint,policyIdentity } from './src/approval.mjs'
import { createCandidate, score } from './src/factory.mjs'
import { trace } from './src/trace.mjs'
import { inspectCodex } from './src/codex.mjs'
import { revise } from './src/revision.mjs'
import { prepare,collect } from './src/evaluation.mjs'
import { inspectSkill } from './src/skill-review.mjs'
import { inspectDependencies } from './src/dependencies.mjs'
import { verifyCache } from './src/cache.mjs'
import { checkInstall } from './src/install-check.mjs'
import { planTransfer,checkTransfer } from './src/transfer-check.mjs'
import { story } from './src/story.mjs'
import { checkpoint,resume } from './src/continuity.mjs'

import {invoke as quality} from './src/harness.mjs'
const usage = [
  'AI-SE '+release+' | node ai-se.mjs',
  '  standalone NEW.zip [--apply]',
  '  standalone DIR --product=codex|claude|copilot [--skills=ID,...] [--agents=ID,...] [--apply]',
  '  install|update|uninstall|rollback DIR [--products=codex,claude,copilot] [--apply]',
  '  install|update DIR --preview [--products=codex,claude,copilot] [--apply]',
  '  quality init DIR [--apply] | quality preflight|snapshot DIR | quality scope DIR PATH... | quality run DIR [NEW_DIR] | quality verify|gate DIR REPORT.json [SHA256]',
  '  fleet FILE [--apply]   (version, operation, targets[{dir,products}])',
  '  doctor DIR [--codex]',
  '  identity DIR [PUBLIC.pem]',
  '  check DIR REQUEST.json [RECEIPT.json PUBLIC.pem]',
  '  dependencies DIR CATALOG.json [MAVEN-RESOLVED.json]',
  '  verify-cache DIR CATALOG.json CACHE_DIR [MAVEN-RESOLVED.json]',
  '  install-check DIR CATALOG.json CACHE_DIR REQUEST.json RECEIPT.json PUBLIC.pem [MAVEN-RESOLVED.json]',
  '  request transfer DIR INTENT.json NEW.json',
  '  transfer-check DIR INTENT.json REQUEST.json RECEIPT.json PUBLIC.pem',
  '  story DIR STORY.json [RECEIPT.json PUBLIC.pem]',
  '  checkpoint DIR HISTORY.json NEW.json',
  '  resume DIR HISTORY.json CHECKPOINT.json SHA256',
  '  request story DIR STORY.json NEW.json',
  '  request dependencies DIR CATALOG.json NEW.json [MAVEN-RESOLVED.json]',
  '  inspect-skill SKILL_DIR',
  '  candidate SPEC.json REVIEW_DIR',
  '  revise SPEC.json REVIEW_DIR',
  '  prepare CASES.json CONDITIONS.json REVIEW_DIR',
  '  trace DIR LEDGER.json',
  '  score CASES.json RUNS.json',
  '  score CASES.json PLAN.json OBSERVATIONS.json'
].join('\n')
async function main([cmd,...args]) {
  if(!cmd||cmd==='--help')return usage
  if(cmd==='standalone')return standalone(args)
  if(cmd==='quality')return quality(args)
  const apply=args.includes('--apply')
  const selected=args.find(a=>a.startsWith('--products='))
  const list=args.filter(a=>!a.startsWith('--'))
  const [dir,file,receipt,key]=list
  if(['install','update','uninstall','rollback'].includes(cmd)&&list.length===1&&
    args.length===1+Number(apply)+Number(!!selected)+Number(args.includes('--preview'))){
    const install=args.includes('--preview')?deployPreview:deploy
    return install(cmd,dir,selected?.slice(11).split(','),apply)
  }
  if(cmd==='fleet'&&list.length===1&&args.length===1+Number(apply)) {
    return fleet(read(dir),apply)
  }
  if(cmd==='doctor'&&list.length===1&&args.length===1+Number(args.includes('--codex'))) {
    const result=doctor(dir)
    if(!result.filesMatch)process.exitCode=1
    if(args.includes('--codex')) {
      if(!result.products?.includes('codex')) throw Error('Codex版が未導入です')
      result.codex=await inspectCodex(dir)
      if(!result.codex.configured && !process.exitCode)process.exitCode=2
    }
    return result
  }
  if(args.length!==list.length)throw Error(usage)
  if(cmd==='checkpoint'&&list.length===3&&/\.json$/i.test(receipt))return checkpoint(...list)
  if(cmd==='resume'&&list.length===4)return resume(...list)
  if(cmd==='request'){
    const [kind,root,source,output,resolved]=list
    if(!/\.json$/i.test(output??''))throw Error(usage)
    let request
    if(kind==='story'&&list.length===4){
      const report=story(root,read(source))
      if(report.blockers.length===1 && report.approval.decision==='hold')request=report.request
    }else if(kind==='dependencies'&&[4,5].includes(list.length)){
      request=inspectDependencies(root,source,resolved).request
    }else if(kind==='transfer'&&list.length===4){
      const plan=planTransfer(root,source)
      if(!plan.request){process.exitCode=2;return {...plan,written:false}}
      request=plan.request
    }else throw Error(usage)
    if(!request){
      process.exitCode=2
      return {written:false,reason:'未解決の指摘または検査不合格。先に '+kind+' で確認してください'}
    }
    const bytes=Buffer.from(JSON.stringify(request))
    if(/^[\\/]{2}/.test(output))throw Error('申請書はローカルに保存してください')
    try{writeFileSync(output,bytes,{flag:'wx',mode:0o600})}
    catch{throw Error('申請書を新規作成できません。出力先と既存ファイルを確認してください')}
    return {written:true,operation:request.operation,fingerprint:digest(bytes),status:'未署名・未承認'}
  }
  if(cmd==='install-check'&&[6,7].includes(list.length)){
    const report=checkInstall(...list)
    if(report.decision!=='verified')process.exitCode=2
    return report
  }
  if(cmd==='transfer-check'&&list.length===5){
    const report=checkTransfer(...list)
    if(report.decision!=='verified')process.exitCode=2
    return report
  }
  if(cmd==='verify-cache'&&[3,4].includes(list.length)){
    const report=verifyCache(...list)
    if(!report.matched)process.exitCode=2
    return report
  }
  if(cmd==='dependencies'&&[2,3].includes(list.length)){
    const report=inspectDependencies(dir,file,receipt)
    if(!report.matched)process.exitCode=2
    return report
  }
  if(cmd==='story'&&[2,4].includes(list.length)){
    const report=story(dir,read(file),receipt&&read(receipt),key&&readFileSync(key),process.env.AI_SE_APPROVERS)
    if(report.decision!=='handoff')process.exitCode=2
    return report
  }
  if(cmd==='inspect-skill'&&list.length===1){
    const result=inspectSkill(dir)
    if(!result.staticChecksPassed)process.exitCode=2
    return result
  }
  if(cmd==='identity'&&[1,2].includes(list.length)){
    return {...policyIdentity(dir),keyHash:file?keyFingerprint(readFileSync(file)):undefined}
  }
  if(cmd==='check'&&[2,4].includes(list.length)){
    const result=checkRequest(dir,readFileSync(file),receipt&&read(receipt),key&&readFileSync(key),process.env.AI_SE_APPROVERS)
    if(result.decision!=='verified')process.exitCode=2
    return result
  }
  if(['candidate','revise'].includes(cmd)&&list.length===2){
    const result=(cmd==='candidate'?createCandidate:revise)(read(dir),file)
    if(!result.inspection.staticChecksPassed)process.exitCode=2
    return result
  }
  if(cmd==='prepare'&&list.length===3)return prepare(read(dir),read(file),receipt)
  if(cmd==='trace'&&list.length===2){
    const report=trace(dir,read(file))
    if(report.missing.length||report.open.length)process.exitCode=2
    return report
  }
  if(cmd==='score'&&[2,3].includes(list.length)){
    const spec=read(dir)
    const scored=score(spec,receipt?collect(spec,read(file),read(receipt)):read(file))
    if(!scored.readyForReview)process.exitCode=2
    return scored
  }
  throw Error(usage)
}
try {
  const result=await main(process.argv.slice(2))
  console.log(typeof result==='string'?result:JSON.stringify(result,null,2))
} catch(error) {
  console.error(error instanceof SyntaxError?'設定ファイルの形式を確認してください':error.message)
  process.exitCode=1
}

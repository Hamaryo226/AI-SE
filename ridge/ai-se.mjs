#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import {writeReport} from './src/report-file.mjs'
import { deploy, doctor, fleet, release } from './src/distribution.mjs'
import { read,digest,controlBytes } from './src/policy.mjs'
import { parseTrialJson,parseScoreJson } from './src/trial-json.mjs'
import { checkRequest,keyFingerprint,policyIdentity } from './src/approval.mjs'
import { createCandidate, score } from './src/factory.mjs'
import { trace } from './src/trace.mjs'
import { doctorCodex } from './src/codex.mjs'
import { revise,verifyRevision } from './src/revision.mjs'
import { compareFile } from './src/pairs.mjs'
import { relay } from './relay/run.mjs'
import { prepare,collect } from './src/evaluation.mjs'
import { inspectSkill } from './src/skill-review.mjs'
import { inspectDependencies } from './src/dependencies.mjs'
import { verifyCache } from './src/cache.mjs'
import { checkInstall } from './src/install-check.mjs'
import { planTransfer,checkTransfer } from './src/transfer-check.mjs'
import { story } from './src/story.mjs'
import { checkpoint,resume } from './src/continuity.mjs'
import { affiliation } from './src/affiliation.mjs'

const usage = [
  'AI-SE '+release+' | node ai-se.mjs',
  '  install|update|uninstall|rollback DIR [--products=codex,claude,copilot] [--apply]',
  '  fleet FILE [--apply]   (version, operation, targets[{dir,products}])',
  '  doctor DIR [--codex]',
  '    --codex は設定検査のみ。実行前阻止は実機再確認まで保留（終了2、ファイル不整合等は1）。',
  '  policy-snapshot DIR NEW.json   (規約の照合票を新規保存)',
  '  policy-diff DIR BASE.json SHA256   (変更・競合時は終了2)',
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
  '  duties check DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC PLAN PLAN_SHA256',
  '  duties preflight DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC PLAN PLAN_SHA256 FOLDER RECORD_SHA256',
  '  relay --help   (担当交代時の差分・依存・現況照合)',
  '  json-preview PRODUCT DIR BEFORE_SHA256 EVENT.json   (完全置換候補の読取検査)',
  '  resources PLAN.json PLAN_SHA256 SHEET.json   (入力・出力・時間・費用)',
  '  office-sample DIR cells|media   (同梱xlsxの原本・更新指示・結果)',
  '  pairs FILE.json   (比較不能・後退・両方誤答は終了2)',
  '  impact-score PLAN.json REPORTS_DIR REVIEW1.json REVIEW2.json PLAN_SHA256',
  '  request story DIR STORY.json NEW.json',
  '  request dependencies DIR CATALOG.json NEW.json [MAVEN-RESOLVED.json]',
  '  inspect-skill SKILL_DIR',
  '  affiliation FILE.json   (所属の根拠不足は終了2)',
  '  candidate SPEC.json REVIEW_DIR',
  '  revise SPEC.json REVIEW_DIR',
  '  verify-revision SPEC.json REVIEW_DIR',
  '  prepare CASES.json CONDITIONS.json REVIEW_DIR',
  '  trace DIR LEDGER.json',
  '  score CASES.json RUNS.json',
  '  score CASES.json PLAN.json OBSERVATIONS.json [PLAN_SHA256]'
].join('\n')
async function main([cmd,...args]) {
  if(!cmd||cmd==='--help')return usage
  if(cmd==='policy-snapshot'||cmd==='policy-diff'){
    const result=(await import('./src/policy-diff.mjs')).policyDifference(cmd,args)
    if(result.status==='hold')process.exitCode=2
    return result
  }
  if(cmd==='duties'){
    const {inspect}=await import('./duties/cli.mjs')
    const report=inspect(args)
    process.exitCode={consistent:0,hold:2,invalid:1}[report.status]
    return report
  }
  if(cmd==='relay')return relay(args)
  if(cmd==='json-preview')return (await import('./src/json-preview.mjs')).jsonPreview(args)
  if(cmd==='resources')return (await import('./src/resources.mjs')).resources(args)
  if(cmd==='office-sample')return (await import('./office/sample-review.mjs')).officeSample(args)
  const apply=args.includes('--apply')
  const selected=args.find(a=>a.startsWith('--products='))
  const list=args.filter(a=>!a.startsWith('--'))
  const [dir,file,receipt,key]=list
  if(['pairs','prepare','score'].includes(cmd)&&args.length!==list.length)throw Error(usage)
  if(['install','update','uninstall','rollback'].includes(cmd)&&list.length===1&&
    args.length===1+Number(apply)+Number(!!selected))return deploy(cmd,dir,selected?.slice(11).split(','),apply)
  if(cmd==='fleet'&&list.length===1&&args.length===1+Number(apply)) {
    return fleet(read(dir),apply)
  }
  if(cmd==='doctor'&&list.length===1&&args.length===1+Number(args.includes('--codex'))) {
    const codex=args.includes('--codex')
    const result=codex?await doctorCodex(dir):doctor(dir)
    if(!result.filesMatch)process.exitCode=1
    else if(result.deploymentLocked||codex)process.exitCode=2
    return result
  }
  if(args.length!==list.length)throw Error(usage)
  if(cmd==='impact-score'&&list.length===5){
    const {impactScore}=await import('./src/impact-score.mjs')
    const result=impactScore(...list)
    if(result.status!=='met')process.exitCode=2
    return result
  }
  if(cmd==='pairs'&&list.length===1){
    const result=compareFile(dir)
    if(result.status==='hold')process.exitCode=2
    return result
  }
  if(cmd==='verify-revision'&&list.length===2){
    const result=verifyRevision(read(dir),file)
    if(!result.staticChecksPassed)process.exitCode=2
    return result
  }
  if(cmd==='affiliation'&&list.length===1){
    const result=affiliation(parseTrialJson(controlBytes(dir,4*1024*1024)))
    if(result.status==='hold')process.exitCode=2
    return result
  }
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
    try{writeReport(output,bytes)}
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
  if(cmd==='score'&&[2,3,4].includes(list.length)&&list.every(s=>s.trim())){
    const spec=read(dir)
    const plan=list.length>=3?controlBytes(file):null
    if(key&&(!plan||digest(plan)!==key))throw Error('試験計画の指紋が一致しません')
    const observations=parseScoreJson(controlBytes(receipt??file,128*1024*1024))
    const scored=score(spec,receipt?collect(spec,parseTrialJson(plan),observations):observations)
    if(key)scored.verifiedPlanHash=key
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

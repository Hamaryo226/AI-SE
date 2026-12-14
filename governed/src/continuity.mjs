import {writeReport} from './report-file.mjs'
// Read-only reconstruction. Never apply patches, evaluate submitted code or grant approvals.
import {lstatSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {isUtf8} from 'node:buffer'
import {isDeepStrictEqual as equal} from 'node:util'
import {controlBytes,digest,parseJson,loadPolicy,policyHash as hashPolicy} from './policy.mjs'
import {story,verifyTargets} from './story.mjs'
import {release} from './distribution.mjs'
import {visible} from './witness.mjs'

function check(ok,message){if(!ok)throw Error(message)}
function fields(row,names){
  check(row&&typeof row==='object'&&!Array.isArray(row)&&equal(Object.keys(row).sort(),names.split(' ').sort()),
    '引き継ぎ項目が不正です '+names)
}
const text=value=>typeof value==='string'&&value.trim()&&!/[\x00-\x1f\x7f]/.test(value)
const fingerprint=value=>digest(JSON.stringify(value))
export const revisionId=entry=>fingerprint(['ai-se/history/v1',entry])
const unique=list=>new Set(list).size===list.length

// Use only pre-existing regular files under the specified project.
function local(root,name,sha256){
  check(text(name)&&!/[\\:<>"|?*]/.test(name),'参照パス不正')
  let file=root
  for(const part of name.split('/')){
    check(part&&!/[. ]$/.test(part)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),'参照パス不正')
    file=join(file,part)
    check(!lstatSync(file).isSymbolicLink(),'リンク経由の参照')
  }
  const data=controlBytes(file)
  check(data&&digest(data)===sha256,'作業ファイルまたは証跡の版不一致')
  return data
}
function sourceLines(bytes){
  check(isUtf8(bytes)&&!bytes.includes(0),'基準の形式不正')
  const lines=bytes.toString('utf8').split(/\r?\n/)
  if(lines.at(-1)==='')lines.pop()
  check(lines.every(line=>!line.includes('\r')),'基準の改行不正')
  check(lines.every(line=>!/^\s*(?:<{7,}|={7,}|>{7,}|\|{7,})/.test(line)),'基準に競合記号が残っています')
  return lines
}

export function compact(dir,history){
  fields(history,'format sources revisions')
  const {format,sources,revisions}=history
  check(format==='ai-se/history/v1'&&Array.isArray(revisions)&&revisions.length&&
    Array.isArray(sources)&&sources.length,'訂正記録または基準不足')
  const root=realpathSync(dir),baseline=new Map(),questions=[],decisions=[],seen=new Set()
  for(const ref of sources){
    fields(ref,'path sha256')
    baseline.set(ref.path,sourceLines(local(root,ref.path,ref.sha256)))
  }
  check(unique(sources.map(r=>r.path.normalize('NFC').toLowerCase())),'基準の重複')
  const policyHash=hashPolicy(loadPolicy(root))
  let previous=null, scope, tests=[], report, last, plan
  const evidence=new Map()
  const conflicts=new Set(),risks=new Set(),prohibitions=new Set()
  for(const [index,entry] of revisions.entries()){
    fields(entry,'prior reason questions ledger')
    check(entry.prior===previous&&text(entry.reason)&&visible(entry.reason)&&Array.isArray(entry.questions),'訂正順または理由が不正です')
    for(const question of entry.questions){
      fields(question,'id issue owner')
      check(typeof question.id==='string'&&/^[A-Z][A-Z0-9-]+$/.test(question.id)&&text(question.owner)&&
        visible(question.owner)&&text(question.issue)&&visible(question.issue)&&!questions.some(q=>q.id===question.id),'未決事項の不備または重複')
      questions.push(question)
    }
    const {ledger}=entry
    plan=ledger.plan
    const {project,sprint,story:id,baseline:base,owners}=plan
    const identity={project,sprint,story:id,baseline:base,owners}
    if(index===0)scope=identity
    check(equal(identity,scope)&&Array.isArray(owners)&&owners.length===sources.length&&
      equal(new Set(owners.map(o=>o.path)),new Set(baseline.keys())),'案件・所有者・変更範囲の不一致')
    for(const {change,review,results} of ledger.attempts){
      for(const ref of [change,review,results])if(ref!==null){
        const prior=evidence.get(ref.file)
        check(!prior||prior===ref.sha256,'同じ証跡に別の版を指定しています')
        evidence.set(ref.file,ref.sha256)
      }
      const bytes=local(root,change.file,change.sha256)
      verifyTargets(bytes,owners,[],baseline)
      for(const ref of [review,results])if(ref!==null)local(root,ref.file,ref.sha256)
    }
    // Derive carry-over from the verified preceding ledger, never from a
    // user-supplied checkpoint or a new reviewer's assertion of completion.
    const carried=last?[...new Set([...last.findings,...last.failed,...(last.unrechecked??[])])]:[]
    report=story(root,ledger,undefined,undefined,undefined,carried)
    check(report.policyHash===policyHash,'照合中に規約が変更されました')
    check(ledger.handoff&&report.history.length,'最新版の差分と引き継ぎが必要です')
    const bindings=plan.tests.map(({expected,...keys})=>keys)
    check(tests.every(old=>bindings.some(current=>equal(old,current))),'必須試験の脱落または追跡先の変更')
    tests=bindings
    for(const attempt of report.history){
      check(!seen.has(attempt.revision),'過去の変更記録の再利用')
      seen.add(attempt.revision)
    }
    last=report.history.at(-1)
    prohibitions.add(plan.excluded)
    risks.add(ledger.handoff.risks)
    for(const item of ledger.conflicts)conflicts.add(item)
    previous=revisionId(entry)
    const outstanding=report.blockers.filter(s=>s!==report.approval.reason)
    decisions.push({version:index+1,reason:entry.reason,
      ...(index+1<revisions.length&&outstanding.length?{blockers:outstanding}:{}),
      failed:[...new Set(report.history.flatMap(a=>[...a.failed,...a.findings]))],
      ...(last.unrechecked?{unrechecked:last.unrechecked}:{}),missing:last.missing,review:report.stages.independentReview})
  }
  // Fail closed on detectable changes during reconstruction.
  for(const ref of sources)local(root,ref.path,ref.sha256)
  for(const [file,sha256] of evidence)local(root,file,sha256)
  check(hashPolicy(loadPolicy(root))===policyHash,'照合中に規約が変更されました')
  const {ledger}=revisions.at(-1)
  const {next,expected}=ledger.handoff
  const results=plan.tests.map(t=>({...t,outcome:last.links.byTest[t.test]?.outcome??'pending',testOwner:null}))
  return {format:'ai-se/checkpoint/v1',release,policyHash,head:previous,scope,sources,
    version:revisions.length,goal:plan.goal,request:plan.request,design:ledger.design,
    prohibitions:[...prohibitions],decisions,questions,conflicts:[...conflicts],risks:[...risks],
    revision:last.revision,unapplied:last.change,lastCorrection:last.correction,
    review:{status:report.stages.independentReview,reviewer:last.reviewer,findings:last.findings,
      ...(last.unrechecked?{unrechecked:last.unrechecked}:{}),ref:last.review},
    results,assignmentRule:'試験担当は台帳に記載なし。照会先や変更担当から推定せず、未確認のまま責任者へ戻す。',
    evidence:last.results,blockers:report.blockers.map(s=>s.replace(/^第(\d+)版 /,'現行仕様の差分 $1 ')),
    next,expected,mode:'inspect-only',approvalTransferred:false,humanAcceptance:'pending',startNextSprint:false}
}
export function checkpoint(dir,input,output){
  const memo=compact(dir,parseJson(controlBytes(input)))
  const bytes=Buffer.from(JSON.stringify(memo,null,2)+'\n')
  writeReport(output,bytes)
  return {sha256:digest(bytes),head:memo.head,version:memo.version,mode:memo.mode}
}
export function resume(dir,input,file,pin){
  const bytes=controlBytes(file)
  check(bytes&&digest(bytes)===pin,'引き継ぎの指紋不一致')
  const memo=parseJson(bytes)
  const history=controlBytes(input)
  const current=compact(dir,parseJson(history))
  check(equal(memo,current)&&history.equals(controlBytes(input))&&bytes.equals(controlBytes(file)),
    '要約・現行台帳・適用規約の不一致')
  return current
}

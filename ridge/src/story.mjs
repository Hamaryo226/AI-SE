import { isUtf8 } from 'node:buffer'
import { readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkRequest } from './approval.mjs'
import {parseJson, digest, loadPolicy,policyHash as hashPolicy } from './policy.mjs'
import { fileDigest, trace } from './trace.mjs'
import {visible} from './witness.mjs'

const text = s => typeof s==='string' && s.trim().length>0
const id = s => text(s) && /^[A-Z][A-Z0-9-]+$/.test(s)
const actor = s => text(s) && /^[a-z0-9][a-z0-9._@-]{0,127}$/.test(s)
const hash = value => digest(JSON.stringify(value))
const unique = list => new Set(list).size===list.length
function check(ok,message) { if(!ok)throw Error(message) }
function fields(value,names) {
  const keys=names.split(' ')
  check(value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k)),
    '記録の項目不正。必要な項目 '+names)
}
function validate(plan,design){
  fields(plan,'project sprint story goal request baseline excluded owners tests')
  check(actor(plan.project) && id(plan.story) && Number.isSafeInteger(plan.sprint) && plan.sprint>=0 &&
    [plan.goal,plan.request,plan.baseline,plan.excluded].every(visible),'計画不正')
  check(Array.isArray(plan.owners) && plan.owners.length,'所有者不足')
  for(const item of plan.owners){
    fields(item,'path owner')
    check(actor(item.owner) && text(item.path) && !/[\\:\x00-\x1f]/.test(item.path) &&
      item.path.split('/').every(p=>p && !/[. ]$/.test(p)),'変更範囲または所有者不正')
  }
  check(Array.isArray(plan.tests) && plan.tests.length,'必須試験不足')
  for(const t of plan.tests){
    fields(t,'requirement criterion design test scope kind expected')
    check([t.requirement,t.criterion,t.design,t.test].every(id) && text(t.expected) &&
      ['model','integration','live'].includes(t.scope) && ['acceptance','regression'].includes(t.kind),
      '試験計画不正')
  }
  check(unique(plan.tests.map(t=>t.test)) && new Set(plan.tests.map(t=>t.kind)).size===2,
    '必須試験重複または受入・回帰試験不足')
  if(design!==null){
    fields(design,'change preserve recovery rationale')
    check(Object.values(design).every(visible),'設計不足')
  }
}

// The first revision covers the plan, design and patch. Subsequent revisions also
// bind the prior records so that earlier findings cannot disappear on replay.
export function storyRevision(plan,design,previous,change,correction){
  return hash(['ai-se/story/v1',plan,design,previous,change,correction])
}

// Accept only ordinary paired unified diff headers for the same existing path.
// Never invoke a patch tool or inspect working files named by the patch.
export function verifyTargets(bytes,owners,blockers,baseline){
  check(isUtf8(bytes) && !bytes.includes(0),'差分の文字コード不正')
  const lines=bytes.toString('utf8').split(/\r?\n/)
  if(lines.at(-1)==='')lines.pop()
  check(lines.every(line=>!line.includes('\r')),'差分の改行不正')
  const paths=[]
  let i=0,conflict=false
  while(i<lines.length){
    const header=lines[i++]
    const path=header.slice(6)
    check(header.startsWith('--- a/') && lines[i++]==='+++ b/'+path,'差分の変更対象不一致')
    paths.push(path)
    const source=baseline?.get(path)
    if(baseline)check(Array.isArray(source),'基準にない変更対象')
    const restored=[]
    function copyGap(start,end){
      if(source)for(let n=start;n<end;n++)restored.push(source[n])
    }
    let oldEnd=0,newEnd=0,changed=false
    const oldLines=[],newLines=[]
    function compare(){
      if(oldLines.length!==newLines.length || oldLines.some((s,n)=>s!==newLines[n]))changed=true
      oldLines.length=newLines.length=0
    }
    while(lines[i]?.startsWith('@@')){
      const m=/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: .*)?$/.exec(lines[i++])
      check(m,'差分形式不正')
      let before=Number(m[2]??1),after=Number(m[4]??1)
      // A zero-width range names the line preceding the insertion point.
      const oldStart=Number(m[1])-Number(before>0),newStart=Number(m[3])-Number(after>0)
      const gap=oldStart-oldEnd,newGap=newStart-newEnd
      const gapStart=oldEnd
      oldEnd=oldStart+before
      newEnd=newStart+after
      check(Number.isSafeInteger(oldEnd) && Number.isSafeInteger(newEnd) && gap>=0 &&
        gap===newGap && before+after>0,'差分の行位置不正')
      if(source)check(oldEnd<=source.length,'差分が基準行を超えています')
      copyGap(gapStart,oldStart)
      // Adjacent hunks can cancel each other out. Compare them together.
      if(gap>0)compare()
      while(before || after){
        const line=lines[i++]
        check([' ','-','+'].includes(line?.[0]),'差分行不正')
        const content=line.slice(1)
        if(line[0]!=='+'){
          if(source)check(source[oldEnd-before]===content,'基準と差分の元の行が一致しません')
          before--
          oldLines.push(content)
        }
        if(line[0]!=='-'){
          after--
          newLines.push(content)
          if(source)restored.push(content)
          if(/^\s*(?:<{7,}|={7,}|>{7,}|\|{7,})/.test(content))conflict=true
        }
        check(before>=0 && after>=0,'差分行数不正')
      }
    }
    compare()
    if(source){
      copyGap(oldEnd,source.length)
      changed=source.length!==restored.length||source.some((s,n)=>s!==restored[n])
    }
    check(changed,'差分に実際の変更行がありません')
  }
  check(unique(paths) && paths.length===owners.length &&
    owners.every(o=>paths.includes(o.path)),'差分と変更範囲の不一致')
  if(conflict)blockers.push('差分に競合記号が残っています')
}

function inspect(root,plan,design,attempts,blockers,carried){
  const used=new Set()
  function verify(ref){
    fields(ref,'file sha256')
    check(fileDigest(root,ref.file)===ref.sha256,'変更または証跡の版不一致')
    check(!used.has(ref.sha256),'差分または証跡の再利用')
    used.add(ref.sha256)
    const bytes=readFileSync(realpathSync(resolve(root,ref.file)))
    check(digest(bytes)===ref.sha256,'検査中に証跡が変更されました')
    return bytes
  }
  function proof(ref,revision){
    const data=parseJson(verify(ref))
    check(data.revision===revision,'レビューまたは試験対象版の不一致')
    return data
  }
  const tests=plan.tests.map(t=>t.test)
  const owners=plan.owners.map(o=>o.owner)
  const requirements=[...new Set(plan.tests.map(t=>t.requirement))]
  // A new specification starts a new patch chain, not a clean review slate.
  const inherited=new Set(carried)
  let previous=null, outstanding=carried
  return attempts.map((attempt,index)=>{
    fields(attempt,'change correction review results')
    const {change,correction,review,results}=attempt
    const last=index===attempts.length-1
    check(index===0 ? correction===null : visible(correction),'修正記録不正')
    verifyTargets(verify(change),plan.owners,blockers)
    const revision=storyRevision(plan,design,previous,change,correction)
    previous=hash([revision,review,results])
    const incomplete=[]
    let reviewer=null, findings=[], unrechecked=outstanding
    if(review===null)incomplete.push('独立レビュー未実施')
    else {
      const r=proof(review,revision)
      fields(r,'revision reviewer summary findings rechecked')
      check(actor(r.reviewer) && visible(r.summary),'レビュー記録不正')
      reviewer=r.reviewer
      if(owners.includes(reviewer))blockers.push('実装担当による自己レビュー '+(index+1))
      for(const list of [r.findings,r.rechecked]){
        check(Array.isArray(list) && unique(list) && list.every(t=>tests.includes(t)),'レビュー指摘の試験ID不正')
      }
      if(!owners.includes(reviewer)){
        const confirmed=new Set(r.rechecked)
        unrechecked=outstanding.filter(t=>!confirmed.has(t))
        for(const t of confirmed)inherited.delete(t)
      }
      const extra=r.rechecked.filter(t=>!outstanding.includes(t))
      const earlier=unrechecked.filter(t=>inherited.has(t))
      const local=unrechecked.filter(t=>!inherited.has(t))
      if(earlier.length)incomplete.push('旧仕様からの未再確認 '+earlier.join(','))
      if(local.length)incomplete.push('前回の指摘または試験不合格の再確認不足 '+local.join(','))
      if(extra.length)incomplete.push('再確認対象の不一致 '+extra.join(','))
      findings=r.findings
    }
    const entries=[]
    if(results!==null){
      const data=proof(results,revision)
      fields(data,'revision results')
      check(Array.isArray(data.results),'試験記録不正')
      for(const row of data.results){
        fields(row,'test observed outcome')
        const test=plan.tests.find(t=>t.test===row.test)
        check(test && (row.outcome==='pending' ? row.observed===null : text(row.observed)),
          '試験IDまたは観測結果不正')
        check(row.outcome!=='passed' || row.observed===test.expected,'合格記録と期待値の不一致 '+row.test)
        const {requirement,criterion,design,test:name,scope}=test
        entries.push({story:plan.story,requirement,criterion,design,test:name,scope,
          changes:[change],evidence:results,outcome:row.outcome})
      }
    }
    const links=trace(root,{requirements,entries})
    const missing=tests.filter(t=>!Object.hasOwn(links.byTest,t) || links.byTest[t].outcome==='pending')
    if(missing.length)incomplete.push('未検証 '+missing.join(','))
    for(const reason of incomplete)blockers.push('第'+(index+1)+'版 '+reason)
    const failed=links.open.filter(t=>links.byTest[t].outcome==='failed')
    const open=[...new Set([...findings,...failed])]
    outstanding=[...new Set([...open,...unrechecked])]
    if(last && open.length)blockers.push('要修正・再試験 '+open.join(','))
    return {revision,change,correction,review,reviewer,findings,results,failed,missing,links,
      ...(unrechecked.length?{unrechecked}:{})}
  })
}

// Read-only inspection. A verified design request never grants final acceptance.
export function story(root,ledger,receipt,pem,registryPath,carried=[]){
  fields(ledger,'format plan design conflicts attempts handoff')
  const {format,plan,design,conflicts,attempts,handoff}=ledger
  check(format==='ai-se/story/v1' && Array.isArray(conflicts) && conflicts.every(visible) &&
    Array.isArray(attempts),'ストーリー記録不正')
  validate(plan,design)
  const policy=loadPolicy(root)
  const policyHash=hashPolicy(policy)
  const {parallel,conflicts:policyConflicts}=policy
  const blockers=[]
  if(policyConflicts.length)blockers.push('規約競合 '+policyConflicts.join(','))
  if(conflicts.length)blockers.push('仕様・差分の競合を人間に照会')
  if(!unique(plan.owners.map(o=>o.path.normalize('NFC').toLowerCase())))blockers.push('変更対象の所有権競合')
  if(design===null)blockers.push('設計未作成')
  check(design!==null || !attempts.length,'設計のない変更記録')
  if(!attempts.length)blockers.push('実装差分未記録')
  const history=inspect(root,plan,design,attempts,blockers,carried)
  if(handoff===null)blockers.push('引き継ぎ未作成')
  else {
    fields(handoff,'revision risks next expected')
    check(history.length && handoff.revision===history.at(-1).revision &&
      [handoff.risks,handoff.next,handoff.expected].every(visible),'引き継ぎの版不一致または記載不足')
  }
  const request={project:plan.project,operation:'design',target:plan.story,
    revision:hash([policyHash,ledger]),scope:'ai-se/story/v1 sprint '+plan.sprint}
  const approval=checkRequest(root,Buffer.from(JSON.stringify(request)),receipt,pem,registryPath)
  if(approval.decision!=='verified')blockers.push(approval.reason)
  else if(approval.policyHash!==policyHash)blockers.push('検査中に規約が変更されました')
  else if(plan.owners.some(o=>o.owner===approval.approver.toLowerCase()))blockers.push('実装担当による設計承認')
  const latest=history.at(-1)
  const stages={plan:'recorded',design:design?'recorded':'pending',implementation:latest?'recorded':'pending',
    independentReview:!latest?.review?'pending':plan.owners.some(o=>o.owner===latest.reviewer)?'self':
      latest.unrechecked?'recheck-required':latest.findings.length?'changes-requested':'recorded',
    tests:!latest || latest.missing.length?'pending':latest.failed.length?'failed':'passed',
    corrections:Math.max(0,history.length-1),handoff:handoff?'recorded':'pending'}
  return {decision:blockers.length?'hold':'handoff',blockers,stages,request,approval,parallel,policyHash,
    conflicts,history,handoff,humanAcceptance:'pending',startNextSprint:false}
}

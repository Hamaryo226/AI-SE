// Reconcile two independent sets of marks. The text is evidence, never an executable input.
import {lstatSync,readdirSync,realpathSync} from 'node:fs'
import {dirname,join,relative,sep,isAbsolute} from 'node:path'
import {controlBytes,digest} from './policy.mjs'
import {parseTrialJson} from './trial-json.mjs'

const roster=[1,2,3]
const name=n=>'trial-'+n+'.txt'
const sha=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const meaningful=s=>typeof s==='string'&&s.isWellFormed()&&
  !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(s)&&/[\p{L}\p{N}]/u.test(s.replace(/\p{Default_Ignorable_Code_Point}/gu,''))
function check(ok){if(!ok)throw Error('入力不正')}
function fields(obj,names){
  check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===names.length&&
    names.every(k=>Object.hasOwn(obj,k)))
}
function bytes(file){
  const data=controlBytes(file,4*1024*1024)
  check(data?.length)
  return data
}
function inside(parent,path){
  const rel=relative(parent,path)
  return !isAbsolute(rel)&&rel.split(sep)[0]!=='..'
}
function checkLocations(reportsDir,files){
  for(const p of [reportsDir,...files])check(typeof p==='string'&&p&&!/^[\\/]{2}/.test(p))
  check(lstatSync(reportsDir).isDirectory())
  const root=realpathSync(reportsDir)
  for(const file of files){
    check(lstatSync(file).isFile())
    const parent=dirname(realpathSync(file))
    check(!inside(root,parent)&&!inside(parent,root))
  }
  const names=readdirSync(root)
  check(names.every(file=>roster.some(n=>name(n)===file)))
  return root
}

function readReport(root,trial,plan){
  const data=controlBytes(join(root,name(trial)),4*1024*1024)
  if(!data)return null
  const lines=new TextDecoder('utf8',{fatal:true}).decode(data).split(/\r?\n/)
  if(lines.at(-1)==='')lines.pop()
  const header=parseTrialJson(lines.shift())
  fields(header,['trial','taskSha256','conditionsSha256','skillSha256'])
  check(header.trial===trial&&header.taskSha256===digest(plan.task)&&
    header.conditionsSha256===digest(plan.conditions)&&header.skillSha256===plan.skillSha256)
  check(lines.length<=10000&&lines.every(meaningful))
  return {sha256:digest(data),count:lines.length,body:digest(lines.join('\n'))}
}

function readReview(path,planSha256,criteria,reports){
  const data=bytes(path)
  const review=parseTrialJson(data)
  fields(review,['reviewer','planSha256','trials'])
  check(review.planSha256===planSha256&&typeof review.reviewer==='string'&&
    /^[A-Z][0-9A-Z_-]{0,47}$/.test(review.reviewer)&&Array.isArray(review.trials))
  const trials=new Map()
  for(const row of review.trials){
    fields(row,['trial','reportSha256','marks'])
    const {trial,reportSha256,marks}=row
    check(roster.includes(trial)&&!trials.has(trial)&&sha(reportSha256)&&Array.isArray(marks))
    const report=reports.get(trial)
    if(report)check(report.sha256===reportSha256)
    const byLine=new Map(),claimed=new Set()
    for(const mark of marks){
      fields(mark,['line','criterion','reason'])
      const {line,criterion,reason}=mark
      check(Number.isInteger(line)&&line>=2&&line<=(report?.count??10000)+1&&
        !byLine.has(line)&&meaningful(reason))
      // A reported finding can cover one expected impact. Repeats count as extras.
      if(criterion!==null){
        check(Number.isInteger(criterion)&&criterion>=1&&criterion<=criteria.length&&!claimed.has(criterion))
        claimed.add(criterion)
      }
      byLine.set(line,criterion)
    }
    trials.set(trial,{reportSha256,byLine})
  }
  return {reviewer:review.reviewer,sha256:digest(data),trials}
}

const fraction=(hits,total)=>({hits,total,ratio:total?hits/total:null})
function reconcile(trial,criteria,reports,reviews){
  const report=reports.get(trial)
  const ballots=reviews.map(r=>r.trials.get(trial))
  if(ballots.every(Boolean))check(ballots[0].reportSha256===ballots[1].reportSha256)
  const missingReviews=ballots.flatMap((b,i)=>b?[]:[i+1])
  const result={trial,reportSha256:report?.sha256??null,missingReport:!report,missingReviews,
    reported:report?.count??null,hits:[],extras:[],ungraded:[],disagreements:[],
    missed:null,criticalMissed:null,critical:null,recall:null,precision:null,status:'hold'}
  if(!report)return result
  const same=roster.find(n=>n<trial&&reports.get(n)?.body===report.body)
  if(same)result.sameBodyAs=same
  for(let line=2;line<=report.count+1;line++){
    const marks=ballots.map(b=>b?.byLine.get(line))
    const missing=marks.flatMap((v,i)=>v===undefined?[i+1]:[])
    if(missing.length)result.ungraded.push({line,missing})
    else if(marks[0]!==marks[1])result.disagreements.push(line)
    else if(marks[0]===null)result.extras.push(line)
    else result.hits.push({line,criterion:marks[0]})
  }
  // Partial reviews cannot establish false negatives or valid denominators.
  if(missingReviews.length||result.ungraded.length||result.disagreements.length)return result
  const ids=criteria.map((_,i)=>i+1),critical=ids.filter(i=>criteria[i-1].critical)
  const found=new Set(result.hits.map(h=>h.criterion))
  check(found.size+result.extras.length===report.count)
  result.missed=ids.filter(i=>!found.has(i))
  result.criticalMissed=critical.filter(i=>!found.has(i))
  result.critical=fraction(critical.length-result.criticalMissed.length,critical.length)
  result.recall=fraction(found.size,ids.length)
  result.precision=fraction(found.size,report.count)
  if(critical.length&&report.count&&!result.criticalMissed.length&&100*found.size>=95*ids.length)
    result.status='met'
  return result
}

export function impactScore(planFile,reportsDir,firstReviewFile,secondReviewFile,planSha256){
  try{
    const files=[firstReviewFile,secondReviewFile]
    const root=checkLocations(reportsDir,[planFile,...files])
    const data=bytes(planFile)
    check(digest(data)===planSha256)
    const plan=parseTrialJson(data)
    fields(plan,['task','conditions','skillSha256','trials','criteria'])
    const {criteria}=plan
    check(plan.trials===3&&meaningful(plan.task)&&meaningful(plan.conditions)&&sha(plan.skillSha256)&&
      Array.isArray(criteria)&&criteria.length>0&&criteria.length<=10000)
    const seen=new Set()
    for(const c of criteria){
      fields(c,['critical','expected'])
      check(typeof c.critical==='boolean'&&meaningful(c.expected))
      const key=c.expected.normalize('NFKC').toLowerCase().replace(/\s/gu,'')
      check(!seen.has(key))
      seen.add(key)
    }
    const reports=new Map(roster.map(n=>[n,readReport(root,n,plan)]))
    const reviews=files.map(f=>readReview(f,planSha256,criteria,reports))
    check(reviews[0].reviewer!==reviews[1].reviewer)
    const trials=roster.map(n=>reconcile(n,criteria,reports,reviews))
    const metTrials=trials.filter(t=>t.status==='met').length
    return {planSha256,reviewSha256:reviews.map(r=>r.sha256),trials,metTrials,
      status:metTrials===3?'met':'hold',scope:'development',humanAcceptance:'not-assessed',
      field:'not-assessed',publicationApproved:false}
  }catch{
    throw Error('影響調査の採点を停止しました。入力領域・版・条件・指紋・審査票の項目と根拠行を確認してください。')
  }
}

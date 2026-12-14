// Reconcile a fixed roster of paired observations. An absent row is not a wrong answer.
import {controlBytes,digest} from './policy.mjs'
import {parseTrialJson} from './trial-json.mjs'

function requireValid(v){
  if(!v)throw Error('比較条件、対象版、試行ID、正誤または証跡を確認してください')
}
const token=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(s)
const fold=s=>s.toLowerCase() // Tokens are ASCII only. Match score's duplicate check.
function exact(v,names){
  requireValid(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===names.length&&
    names.every(k=>Object.hasOwn(v,k)))
}

export function pairs(input){
  exact(input,['cases','previous','candidate'])
  const {cases,previous,candidate}=input
  requireValid(Array.isArray(cases)&&cases.length>0&&cases.length<=100000)
  for(const id of cases)requireValid(token(id))
  requireValid(new Set(cases.map(fold)).size===cases.length)
  const planned=new Set(cases)
  const proof=new Set()
  function collect(batch){
    exact(batch,['version','conditions','rows'])
    requireValid(token(batch.version)&&token(batch.conditions)&&Array.isArray(batch.rows)&&
      batch.rows.length<=cases.length)
    const byId=new Map()
    for(const row of batch.rows){
      exact(row,['id','correct','evidence'])
      requireValid(planned.has(row.id)&&!byId.has(row.id)&&typeof row.correct==='boolean'&&
        token(row.evidence)&&!proof.has(fold(row.evidence)))
      proof.add(fold(row.evidence))
      byId.set(row.id,row.correct)
    }
    return byId
  }
  const before=collect(previous),after=collect(candidate)
  requireValid(previous.conditions===candidate.conditions&&fold(previous.version)!==fold(candidate.version))
  const correctBoth=[],wrongBoth=[],improved=[],regressed=[],unpaired=[]
  for(const id of cases){
    if(!before.has(id)||!after.has(id)){
      const missing=[]
      if(!before.has(id))missing.push('previous')
      if(!after.has(id))missing.push('candidate')
      unpaired.push({id,missing})
      continue
    }
    const a=before.get(id),b=after.get(id)
    const group=a?(b?correctBoth:regressed):(b?improved:wrongBoth)
    group.push(id)
  }
  // Count again directly from each input, independently of the four-way classification.
  function recount(rows,other){
    let paired=0,correct=0
    for(const row of rows){
      if(!other.has(row.id))continue
      paired++
      if(row.correct)correct++
    }
    return {paired,correct}
  }
  const old=recount(previous.rows,after),current=recount(candidate.rows,before)
  const n=correctBoth.length+wrongBoth.length+improved.length+regressed.length
  const net=improved.length-regressed.length
  requireValid(old.paired===n&&current.paired===n&&unpaired.length+n===cases.length&&
    old.correct===correctBoth.length+regressed.length&&current.correct===correctBoth.length+improved.length&&
    current.correct-old.correct===net)
  const totals=n?{n,previous:old.correct,candidate:current.correct,net}:null
  const rates={previous:n?old.correct/n:null,candidate:n?current.correct/n:null}
  const complete=unpaired.length===0
  const status=complete&&!regressed.length&&!wrongBoth.length?'compared':'hold'
  return {versions:{previous:previous.version,candidate:candidate.version},conditions:previous.conditions,
    planned:cases.length,paired:n,totals,rates,correctBoth,wrongBoth,improved,regressed,unpaired,
    complete,status,publicationApproved:false}
}

export function compareFile(path){
  try{
    requireValid(typeof path==='string'&&!/^[\\/]{2}/.test(path))
    const bytes=controlBytes(path)
    requireValid(bytes?.length)
    return {sha256:digest(bytes),...pairs(parseTrialJson(bytes))}
  }catch{
    // Never echo a malformed input, a customer path or the text of a rejected field.
    throw Error('比較を停止しました。ローカルの入力形式・観測条件・試行ID・証跡IDを確認してください。')
  }
}

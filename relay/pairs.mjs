// A09: reconcile a predeclared set of trial IDs without imputing missing answers.
import {controlBytes,digest} from '../preview/src/policy.mjs'
import {parseTrialJson} from '../preview/src/trial-json.mjs'

function requireValid(v){
  if(!v)throw Error('比較条件、対象版、ID、正誤または証跡が不正です')
}
const token=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(s)
function exact(v,names){
  requireValid(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===names.length&&
    names.every(k=>Object.hasOwn(v,k)))
}
export function pairs(input){
  exact(input,['cases','previous','candidate'])
  const {cases,previous,candidate}=input
  requireValid(Array.isArray(cases)&&cases.length>0&&cases.length<=100000&&cases.every(token))
  const unique=new Set(cases)
  requireValid(unique.size===cases.length)
  const proof=new Set()
  function collect(batch){
    exact(batch,['version','conditions','rows'])
    requireValid(token(batch.version)&&token(batch.conditions)&&Array.isArray(batch.rows))
    const byId=new Map()
    for(const row of batch.rows){
      exact(row,['id','correct','evidence'])
      requireValid(unique.has(row.id)&&!byId.has(row.id)&&typeof row.correct==='boolean'&&
        token(row.evidence)&&!proof.has(row.evidence))
      proof.add(row.evidence)
      byId.set(row.id,row.correct)
    }
    return byId
  }
  const before=collect(previous),after=collect(candidate)
  requireValid(previous.conditions===candidate.conditions&&previous.version!==candidate.version)
  const correctBoth=[],wrongBoth=[],improved=[],regressed=[],unpaired=[]
  let oldCount=0,newCount=0
  for(const id of cases){
    if(!before.has(id)||!after.has(id)){
      unpaired.push({id,missing:['previous','candidate'].filter(k=>!(k==='previous'?before:after).has(id))})
      continue
    }
    const a=before.get(id),b=after.get(id)
    oldCount+=Number(a)
    newCount+=Number(b)
    const group=a?(b?correctBoth:regressed):(b?improved:wrongBoth)
    group.push(id)
  }
  const n=cases.length-unpaired.length
  requireValid(oldCount===correctBoth.length+regressed.length&&newCount===correctBoth.length+improved.length&&
    newCount-oldCount===improved.length-regressed.length&&n===correctBoth.length+wrongBoth.length+improved.length+regressed.length)
  const totals=n?{n,previous:oldCount,candidate:newCount,net:newCount-oldCount}:null
  return {planned:cases.length,totals,correctBoth,wrongBoth,improved,regressed,unpaired,
    complete:unpaired.length===0,publicationApproved:false}
}
if(import.meta.main){
  try{
    if(process.argv.length!==3)throw Error()
    const bytes=controlBytes(process.argv[2])
    const result=pairs(parseTrialJson(bytes))
    console.log(JSON.stringify({sha256:digest(bytes),...result},null,2))
    if(!result.complete||result.regressed.length||result.wrongBoth.length)process.exitCode=2
  }catch{
    console.error('比較を停止しました。入力形式・観測条件・証跡IDを確認してください。')
    process.exitCode=1
  }
}

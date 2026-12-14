// One fixed task, three trials, one version. No product invocation or charge inference.
import {controlBytes,digest} from '../refreshed/src/policy.mjs'
import {parseTrialJson} from '../refreshed/src/trial-json.mjs'

function requireValid(ok){
  if(!ok)throw Error('計画と計測票を照合できません')
}
function exact(value,keys){
  requireValid(value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)))
}
const pin=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
const count=v=>Number.isSafeInteger(v)&&v>=0&&!Object.is(v,-0)
const columns=['inputTokens','outputTokens','elapsedMs','costMicroYen']
export function assess(planBytes,expectedHash,rowsBytes){
  requireValid(pin(expectedHash)&&digest(planBytes)===expectedHash)
  const p=parseTrialJson(planBytes),sheet=parseTrialJson(rowsBytes)
  exact(p,['schema','skill','condition','limits'])
  requireValid(p.schema==='ai-se/resource-trial/v1'&&p.skill==='ai-se-skill-factory')
  const conditions=['prompt','bundle','environment','model','permissions','start','meter']
  exact(p.condition,conditions)
  requireValid(conditions.every(k=>pin(p.condition[k])))
  exact(p.limits,columns)
  requireValid(columns.every(k=>count(p.limits[k])||p.limits[k]===null))
  exact(sheet,['planHash','rows'])
  requireValid(sheet.planHash===expectedHash&&Array.isArray(sheet.rows)&&sheet.rows.length<=3)
  const trials=new Set(),proofs=new Set()
  for(const row of sheet.rows){
    exact(row,['trial','observed','evidence','quality',...columns])
    exact(row.observed,conditions)
    requireValid(conditions.every(k=>row.observed[k]===p.condition[k]))
    requireValid([1,2,3].includes(row.trial)&&!trials.has(row.trial))
    requireValid(pin(row.evidence)&&!proofs.has(row.evidence))
    requireValid([true,false,null].includes(row.quality))
    requireValid(columns.every(k=>row[k]===null||count(row[k])))
    proofs.add(row.evidence)
    trials.add(row.trial)
  }
  const metrics={}
  for(const [i,key] of columns.entries()){
    const values=sheet.rows.map(row=>row[key]).filter(v=>v!==null).sort((a,b)=>a-b)
    const limit=p.limits[key],complete=values.length===3
    const partialSum=values.reduce((sum,n)=>sum+BigInt(n),0n)
    const over=limit!==null&&(i<2?values.filter(n=>n>limit).length>=2:
      i===2?values.some(n=>n>limit):partialSum>BigInt(limit))
    // No imputation. Even incomplete series can already exceed a budget.
    metrics['N0'+(i+1)]={key,operation:['median','median','maximum','sum'][i],limit,
      measured:values.length,value:!complete?null:i<2?values[1]:i===2?values[2]:String(partialSum),
      ok:over?false:!complete||limit===null?null:true}
  }
  const quality=sheet.rows.some(r=>r.quality===false)?false:
    trials.size===3&&sheet.rows.every(r=>r.quality===true)?true:null
  const all=Object.values(metrics).map(m=>m.ok)
  return {planHash:expectedHash,sheetHash:digest(rowsBytes),metrics,quality,
    missingTrials:[1,2,3].filter(n=>!trials.has(n)),
    reviewable:quality===true&&all.every(v=>v===true),humanAcceptance:'pending',publicationApproved:false}
}

if(import.meta.main){
  try{
    const args=process.argv.slice(2)
    requireValid(args.length===3&&args.every(v=>v.trim()&&!/^[\\/]{2}/.test(v)))
    const [plan,hash,sheet]=args
    const get=file=>controlBytes(file,65536)
    const result=assess(get(plan),hash,get(sheet))
    requireValid(digest(get(plan))===hash&&digest(get(sheet))===result.sheetHash)
    console.log(JSON.stringify(result,null,2))
    if(!result.reviewable)process.exitCode=2
  }catch{
    console.error('計画・指紋・計測票を確認してください。')
    process.exitCode=1
  }
}

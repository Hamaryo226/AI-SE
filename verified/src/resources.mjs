// One fixed task, one version and three trials. No product invocation or charge inference.
import {controlBytes,digest} from './policy.mjs'
import {parseTrialJson} from './trial-json.mjs'

const maxBytes=64*1024
const conditions=['prompt','bundle','environment','model','permissions','start','meter']
const measures={
  N01:['inputTokens','median'],
  N02:['outputTokens','median'],
  N03:['elapsedMs','maximum'],
  N04:['costMicroYen','sum']
}
const columns=Object.values(measures).map(([key])=>key)
const pin=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
const count=v=>v===null||(Number.isSafeInteger(v)&&v>=0&&!Object.is(v,-0))
function invalid(){
  throw Error('計画・指紋・計測票を確認してください。')
}
function exact(value,keys){
  if(!value||typeof value!=='object'||Array.isArray(value)||
     Object.keys(value).length!==keys.length||!keys.every(k=>Object.hasOwn(value,k)))invalid()
}
function decode(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length>maxBytes)invalid()
  try{return parseTrialJson(bytes)}catch{invalid()}
}

function metric(rows,key,operation,limit){
  const values=rows.map(row=>row[key]).filter(v=>v!==null).sort((a,b)=>a-b)
  const measured=values.length
  // With nonnegative counts, filling gaps with zero yields a lower bound.
  // Use that bound only to prove failure. Never report it as a measurement.
  let lower
  if(operation==='sum')lower=values.reduce((sum,n)=>sum+BigInt(n),0n)
  else if(operation==='median')lower=values.at(-2)??0
  else lower=values.at(-1)??0
  const value=measured!==3?null:operation==='sum'?String(lower):lower
  const ok=limit===null?null:lower>limit?false:measured===3?true:null
  return {key,operation,limit,measured,value,ok}
}

export function assess(planBytes,expectedHash,rowsBytes){
  if(!pin(expectedHash)||!(planBytes instanceof Uint8Array)||planBytes.length>maxBytes||
     digest(planBytes)!==expectedHash)invalid()
  const p=decode(planBytes)
  exact(p,['schema','skill','condition','limits'])
  if(p.schema!=='ai-se/resource-trial/v1'||p.skill!=='ai-se-skill-factory')invalid()
  exact(p.condition,conditions)
  exact(p.limits,columns)
  if(!conditions.every(k=>pin(p.condition[k]))||!columns.every(k=>count(p.limits[k])))invalid()

  const sheet=decode(rowsBytes)
  exact(sheet,['planHash','rows'])
  if(sheet.planHash!==expectedHash||!Array.isArray(sheet.rows)||sheet.rows.length>3)invalid()
  const trials=new Set()
  // A pre-trial document cannot also serve as an independent trial record.
  const used=new Set([expectedHash,...Object.values(p.condition)])
  for(const row of sheet.rows){
    exact(row,['trial','observed','evidence','quality',...columns])
    exact(row.observed,conditions)
    if(!conditions.every(k=>row.observed[k]===p.condition[k])||
       ![1,2,3].includes(row.trial)||trials.has(row.trial)||
       !pin(row.evidence)||used.has(row.evidence)||
       ![true,false,null].includes(row.quality)||!columns.every(k=>count(row[k])))invalid()
    used.add(row.evidence)
    trials.add(row.trial)
  }

  const metrics={}
  for(const [id,[key,operation]] of Object.entries(measures)){
    metrics[id]=metric(sheet.rows,key,operation,p.limits[key])
  }
  const quality=sheet.rows.some(r=>r.quality===false)?false:
    trials.size===3&&sheet.rows.every(r=>r.quality===true)?true:null
  return {planHash:expectedHash,sheetHash:digest(rowsBytes),metrics,quality,
    missingTrials:[1,2,3].filter(n=>!trials.has(n)),
    reviewable:quality===true&&Object.values(metrics).every(m=>m.ok===true),
    humanAcceptance:'pending',publicationApproved:false}
}

export function resources(args){
  try{
    if(!Array.isArray(args)||args.length!==3||
       !args.every(v=>typeof v==='string'&&v.trim()&&!/^(?:--|[\\/]{2})/.test(v)))invalid()
    const [plan,hash,sheet]=args
    const get=file=>controlBytes(file,maxBytes)
    if(!pin(hash))invalid()
    const planBytes=get(plan)
    if(digest(planBytes)!==hash)invalid()
    const result=assess(planBytes,hash,get(sheet))
    if(digest(get(plan))!==hash||digest(get(sheet))!==result.sheetHash)invalid()
    if(!result.reviewable)process.exitCode=2
    return result
  }catch{invalid()}
}

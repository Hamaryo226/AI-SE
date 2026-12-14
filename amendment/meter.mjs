import {digest} from '../governed/src/policy.mjs'
import {parseTrialJson} from '../governed/src/trial-json.mjs'

const metrics=['inputTokens','outputTokens','elapsedMs','costMicroYen']
const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const hash=x=>digest(JSON.stringify(x))
function check(ok){
  if(!ok)throw Error('試行、条件、成果物、審査結果または計測原票を確認してください')
}
function exact(row,keys){
  check(row && typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===keys.length&&
    keys.every(key=>Object.hasOwn(row,key)))
}

// Three separate activity types. Only use runs may be controls.
// Calculate each binding from the actual input/output bytes before joining the reviews.
export function binding({phase,step,trial,task,data,conditions,guide,previous,output}){
  const bytes=x=>x instanceof Uint8Array&&x.length>0
  check(['normal','revised'].includes(phase)&&['create','improve','use'].includes(step)&&[1,2,3].includes(trial))
  check([task,data,conditions,output].every(bytes)&&(bytes(guide)||(step==='use'&&guide===null)))
  check(step==='improve'?bytes(previous):previous===null)
  return {phase,step,trial,task:digest(task),data:digest(data),conditions:digest(conditions),
    guide:guide===null?null:digest(guide),previous:previous===null?null:digest(previous),output:digest(output)}
}
function readSheet(bytes){
  check(bytes instanceof Uint8Array && bytes.length>0 && bytes.length<=65536)
  return parseTrialJson(bytes)
}

// Call once per three-trial series. The pin list must be preserved separately,
// before the scores are joined. A missing receipt has a null pin, never zero cost.
export function joinMeasurements(runs,register,registerHash,receipts,grades,gradeHash){
  check(pin(gradeHash)&&digest(grades)===gradeHash)
  const reviewed=readSheet(grades)
  check(pin(registerHash)&&digest(register)===registerHash)
  const entries=readSheet(register)
  check([runs,entries,receipts,reviewed].every(a=>Array.isArray(a)&&a.length===3))
  const seen=new Set()
  const rows=[]
  for(let i=0;i<3;i++){
    const run=runs[i],entry=entries[i],receipt=receipts[i]
    exact(run,['binding','score','quality'])
    exact(run.binding,['phase','step','trial','task','data','conditions','guide','previous','output'])
    const {phase,step,trial,task,data,conditions,guide,previous,output}=run.binding
    check([task,data,conditions,output,run.score].every(pin)&&[true,false,null].includes(run.quality))
    check(['normal','revised'].includes(phase)&&['create','improve','use'].includes(step)&&
      (pin(guide)||(step==='use'&&guide===null))&&(step==='improve'?pin(previous):previous===null))
    const first=runs[0].binding
    check(['phase','step','task','data','conditions'].every(k=>run.binding[k]===first[k])&&
      (step==='use'?(guide===null)===(first.guide===null):guide===first.guide))
    exact(entry,['trial','activity','receipt'])
    check(trial===i+1&&entry.trial===trial&&entry.activity===hash(run.binding))
    check(reviewed[i]===hash([run.binding,run.score,run.quality]))
    const key={trial,activity:entry.activity,score:run.score,quality:run.quality,receipt:entry.receipt}
    if(entry.receipt===null){
      check(receipt===null)
      rows.push({...key,values:null})
      continue
    }
    check(pin(entry.receipt)&&receipt instanceof Uint8Array&&digest(receipt)===entry.receipt)
    const observation=readSheet(receipt)
    exact(observation,['activity','record','values'])
    check(observation.activity===entry.activity&&pin(observation.record)&&!seen.has(observation.record))
    seen.add(observation.record)
    exact(observation.values,metrics)
    for(const x of Object.values(observation.values))check(x===null||Number.isSafeInteger(x)&&x>=0)
    rows.push({...key,record:observation.record,values:observation.values})
  }
  const totals={}
  for(const k of metrics){
    const values=rows.map(r=>r.values?.[k]??null).filter(x=>x!==null)
    totals[k]={observed:values.length,sum:values.length===3?String(values.reduce((n,x)=>n+BigInt(x),0n)):null}
  }
  return {registerHash,gradeHash,rows,totals,complete:metrics.every(k=>totals[k].observed===3),
    quality:rows.some(r=>r.quality===false)?false:rows.every(r=>r.quality===true)?true:null,
    comparisonApproved:false}
}

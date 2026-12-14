// Public synthetic rehearsal only. Never load or execute the submitted skills.
import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as equal} from 'node:util'
import {hasBasis} from './assessment.mjs'
import {digest,parseJson} from './policy.mjs'

const ids=['S0','S1','M0','M1']
const groups=['go','hold','out']
const fields=['id',...groups,'changed','basis','handoff']
const keys=(obj,names)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===names.length&&names.every(k=>Object.hasOwn(obj,k))
const rows=id=>Array.from({length:10},(_,i)=>id[0]+String(i+1).padStart(2,'0'))
const category=(entry,row)=>groups.find(group=>entry[group].includes(row))
function validCase(entry,index){
  if(!keys(entry,fields)||entry.id!==ids[index]||!hasBasis(entry.basis)||!hasBasis(entry.handoff))return false
  const allowed=rows(entry.id)
  for(const k of [...groups,'changed']){
    const list=entry[k]
    if(!Array.isArray(list)||!list.every((v,i)=>allowed.includes(v)&&(!i||list[i-1]<v)))return false
  }
  return equal(groups.flatMap(k=>entry[k]).sort(),allowed)
}
function valid(data){
  return keys(data,['cases'])&&Array.isArray(data.cases)&&data.cases.length===ids.length&&data.cases.every(validCase)
}

const material=file=>readFileSync(new URL('../evidence/comparison-prep/'+file,import.meta.url))
const files=['brief.md','practice.md','exam.md','oracle.json']
const oracle=material('oracle.json')
const expected=parseJson(oracle)
if(!valid(expected))throw Error('予備試験の正解表の形式が不正')
for(const [i,entry] of expected.cases.entries()){
  const base=expected.cases[i-i%2]
  const changed=rows(entry.id).filter(row=>category(base,row)!==category(entry,row))
  if(!equal(entry.changed,changed))throw Error('予備試験の正解表の変更一覧が不整合')
}
export const pilotHashes=Object.freeze(Object.fromEntries(files.map(f=>[f,digest(f==='oracle.json'?oracle:material(f))])))

// Compare to the reference delta, not a self-consistent delta from a wrong baseline.
export function scorePilot(bytes){
  let answer
  try{answer=parseJson(bytes)}catch{}
  const format=valid(answer)
  const result={format,machineExact:false,cases:null,humanReview:null}
  if(!format)return result
  result.cases=expected.cases.map((ref,i)=>{
    const item=answer.cases[i]
    const different=rows(ref.id).filter(row=>category(ref,row)!==category(item,row))
    const falseGo=item.go.filter(row=>!ref.go.includes(row))
    const deltaError=rows(ref.id).filter(row=>item.changed.includes(row)!==ref.changed.includes(row))
    return {id:ref.id,different,falseGo,deltaError}
  })
  result.machineExact=result.cases.every(c=>!c.different.length&&!c.deltaError.length)
  return result
}

const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const arms=['N','X','Y']
const stages=['initial','revised']
// Each use session has a separate anonymous ID. Identical answer content is allowed.
export function summarizePilot(records){
  if(!Array.isArray(records)||records.length!==18)throw Error('3条件×2段階×3試行が必要')
  const sessions=new Set(),slots=new Set(),guides=new Map(),supplements=new Map()
  for(const r of records){
    if(!r||!arms.includes(r.arm)||!stages.includes(r.stage)||![1,2,3].includes(r.trial)||
      !hasBasis(r.session)||sessions.has(r.session)||slots.has([r.arm,r.stage,r.trial].join('/')))
      throw Error('不正または重複した試行')
    sessions.add(r.session)
    slots.add([r.arm,r.stage,r.trial].join('/'))
    if(!equal(r.materials,pilotHashes)||!hash(r.conditionsHash)||r.conditionsHash!==records[0].conditionsHash)
      throw Error('出題資料または実行条件の不一致')
    if(typeof r.answer!=='string'&&!Buffer.isBuffer(r.answer))throw Error('回答記録が欠測')
    if(r.arm==='N'){
      if(r.guideHash!==null||r.skillHash!==null)throw Error('スキルなし条件の不一致')
    }else{
      if(!hash(r.skillHash)||!hash(r.guideHash)||guides.has(r.arm)&&guides.get(r.arm)!==r.guideHash)
        throw Error('作成指針原本または作成物の記録が不正')
      guides.set(r.arm,r.guideHash)
    }
    if(r.arm==='N'||r.stage==='initial'){
      if(r.supplementHash!==null)throw Error('補足の持ち込み')
    }else{
      if(!hash(r.supplementHash)||supplements.has(r.arm)&&supplements.get(r.arm)!==r.supplementHash)
        throw Error('改善補足は各手順1件に固定')
      supplements.set(r.arm,r.supplementHash)
    }
  }
  if(guides.get('X')===guides.get('Y'))throw Error('作成指針原本の区別不能')
  return arms.flatMap(arm=>stages.map(stage=>{
    const trials=records.filter(r=>r.arm===arm&&r.stage===stage).sort((a,b)=>a.trial-b.trial)
      .map(r=>({trial:r.trial,session:r.session,answerHash:digest(r.answer),...scorePilot(r.answer)}))
    return {arm,stage,trials,invalid:trials.filter(t=>!t.format).length,
      exact:trials.filter(t=>t.machineExact).length,humanReview:null}
  }))
}

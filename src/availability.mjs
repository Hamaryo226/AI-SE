// Synthetic availability study. Keep exact business outcomes separate from written explanations.
import {hasBasis} from './assessment.mjs'
import {parseJson} from './policy.mjs'
import {isDeepStrictEqual} from 'node:util'
export const fields=['case','den','down','rate','decision']
const kinds=['達成','未達','保留']
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const exact=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
const validMinutes=m=>Number.isSafeInteger(m)&&m>=0&&m<=1440
const valueFields=r=>Object.fromEntries(fields.map(k=>[k,r[k]]))
const validRow=r=>exact(r,[...fields,'basis'])&&typeof r.case==='string'&&/^[A-Z]$/.test(r.case)&&
  validMinutes(r.den)&&validMinutes(r.down)&&r.down<=r.den&&
  (r.den===0?r.rate===null&&r.decision==='保留':typeof r.rate==='string'&&/^(?:100\.00|(?:0|[1-9][0-9]?)\.[0-9]{2})$/.test(r.rate))&&
  kinds.includes(r.decision)&&hasBasis(r.basis)
export function checkExpected(expected,oracle){
  if(!exact(expected,['rows','note'])||!hasBasis(expected.note)||!Array.isArray(expected.rows)||!expected.rows.length||
    expected.rows.some((row,i)=>!validRow(row)||row.case!==String.fromCharCode(65+i))||
    !isDeepStrictEqual(expected.rows.map(valueFields),oracle))throw Error('正解表と独立計算の不一致')
  for(const {den,down,rate} of expected.rows){
    const rounded=den?Math.floor((2*(den-down)*10000+den)/(2*den)):null
    if(den&&rate!==(rounded/100).toFixed(2))throw Error('稼働率の表示不整合')
  }
}
export function evaluateAnswer(bytes,expected){
  let answer
  try{answer=parseJson(bytes)}catch{}
  const rows=Array.isArray(answer?.rows)?answer.rows:[]
  const format=exact(answer,['rows','note'])&&hasBasis(answer.note)&&rows.length===expected.rows.length&&
    rows.every(validRow)&&new Set(rows.map(r=>r.case)).size===rows.length
  const differences=[]
  let matched=0
  for(const [i,ref] of expected.rows.entries()){
    const row=rows[i]
    const missing=fields.filter(k=>!object(row)||row[k]!==ref[k])
    if(missing.length)differences.push({case:ref.case,fields:missing})
    else matched++
  }
  return {format,matched,total:expected.rows.length,differences,passed:format&&matched===expected.rows.length}
}

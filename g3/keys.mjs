import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {expected,sensitivity} from '../dials/oracle.mjs'
import {compareModels} from '../dials/variants.mjs'
import {cases,input} from '../folios/check.mjs'

// Independently propagate availability in waves, without recursive base lookup.
export function wave(rows){
  const past=rows.map(r=>{
    if(r.old==='現地廃棄') return r.proof==='受理'?'完了':'証明待ち'
    return {'返却済':'完了','旧版なし':'不要','未返却':'要回収',null:'要照会'}[r.old]
  })
  const result=rows.map(({id,scope},i)=>({id,old:past[i],new:
    scope==='廃止'?'配布対象外':['不要','完了'].includes(past[i])?'本冊待ち':'旧版待ち'}))
  const ready=new Set()
  for(;;){
    const next=rows.filter((r,i)=>result[i].new==='本冊待ち' &&
      (r.base===null||rows.some(p=>p.site===r.site && p.doc===r.base && ready.has(p.id))))
    if(!next.length) return result
    for(const r of next){
      ready.add(r.id)
      result[rows.indexOf(r)].new='配布可'
    }
  }
}
export function keys(){
  const meter=JSON.parse(execFileSync(process.execPath,['dials/review/recount.mjs','request']))
  assert.deepEqual(meter,expected)
  const extra=compareModels()
  const faults=sensitivity()
  assert.equal(faults.length,21)
  const {first,second,diff,detected}=cases()
  assert.equal(detected.length,10)
  assert.deepEqual(wave(input('request')),first)
  assert.deepEqual(wave(input('change')),second)
  return {meter,extra,first,second,diff,meterFaults:faults,folioFaults:detected}
}
if(import.meta.main) console.log(JSON.stringify(keys(),null,2))

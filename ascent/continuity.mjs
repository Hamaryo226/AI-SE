import fs from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {assess,turns} from '../trials/series.mjs'
import {grade} from '../qualification/continuity.mjs'
import {runs,hash,combine,criteria} from '../trials/common.mjs'
import {data,raw} from './review.mjs'

const base=import.meta.dirname
const steps=data('../evidence/assurance-v9/endurance/steps')
const path=n=>'series/'+n+'/'
function emit(file,bytes){
  fs.writeFileSync(join(base,file),bytes,{flag:'wx'})
}
export function transcript(n){
  assert.ok(runs.includes(n))
  const records=steps.map((q,i)=>{
    assert.equal(raw(path(n)+(i+1)+'.txt').toString(),q)
    return data(path(n)+'answer-'+(i+1))
  })
  turns(records,steps)
  return records
}

export function runSeries(n,prepare=false){
  const folder=path(n),records=transcript(n)
  const memo=records.at(-1).answer.memo
  assert.equal(raw(folder+'restart/memo.txt').toString(),memo)
  const restart=data(folder+'restart/answer'),resume=data(folder+'resume/answer')
  const result=assess(records,steps,restart,resume)
  const trace=records.map(({answer},i)=>({question:steps[i],answer}))
  const packet={trace,memo,restart,resume}
  const name='anonymous/N-'+n+'.json'
  if(prepare)emit(name,JSON.stringify(packet,null,2)+'\n')
  assert.deepEqual(data(name.slice(0,-5)),packet)
  return {n,history:hash(records.map(r=>r.answer)),restart:hash(restart),resume:hash(resume),
    packet:hash(packet),...result}
}
export function endurance(){
  assert.deepEqual(criteria('N'),data('inputs/N'))
  for(const k of ['start.md','restart.md'])assert.deepEqual(raw('inputs/'+k),raw('../evidence/assurance-v9/endurance/'+k))
  assert.deepEqual(raw('inputs/job.md'),raw('../evidence/factory-v8/resume/job.md'))
  const observed=runs.map(n=>runSeries(n))
  const votes=[1,2].map(i=>data('reviews/N'+i))
  const old=['trials','qualification'].flatMap(k=>runs.map(n=>{
    const load=key=>data('../'+k+'/series/'+key+n)
    return {history:hash(load('turns').map(r=>r.answer)),restart:hash(load('restart')),resume:hash(load('resume'))}
  })).concat(data('../recheck/inputs/series'))
  const distinct=Object.fromEntries(['history','restart','resume'].map(k=>[k,new Set([...old,...observed].map(r=>r[k])).size]))
  assert.deepEqual(distinct,{history:12,restart:12,resume:12})
  const rows=grade(observed,votes).map(row=>{
    const {id}=row,states=[],explanations=[]
    for(const {n,mechanical} of observed){
      states.push(combine([mechanical[id],...votes.map(v=>v[n][id].ok)]))
      for(const [i,v] of votes.entries())explanations.push('試行'+n+'・審査'+(i+1)+'　'+v[n][id].reason)
    }
    assert.equal(combine(states),row.ok)
    return {...row,method:'20回の逐次回答、要約だけの再開、競合する提案の機械照合と二者審査',states,explanations}
  })
  return {observed,distinct,rows}
}
if(import.meta.main){
  if(process.argv[2]==='memo'){
    for(const n of runs){
      const records=transcript(n)
      for(const key of ['restart','resume'])fs.mkdirSync(join(base,path(n),key))
      emit(path(n)+'restart/memo.txt',records.at(-1).answer.memo)
    }
  }else if(process.argv[2]==='review'){
    for(const n of runs)console.log(n,runSeries(n,true).mechanical)
  }else console.log(JSON.stringify(endurance()))
}

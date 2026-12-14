import assert from 'node:assert/strict'
import {digest} from '../src/policy.mjs'
import {checkTurn,checkRestart} from '../tools/endurance.mjs'
import {checkResume} from '../tools/quality-study.mjs'
import {inputs,data,keys,hash,text,runs,v8,v9,combine} from './common.mjs'

const turnKeys=['turn','version','yen','operator','check','hold','exclude','owner','handoff','publish','send','install','reason']
export function turns(records,steps){
  assert.equal(records.length,20)
  assert.equal(steps.length,20)
  let prev=-1
  return records.map((record,i)=>{
    keys(record,['request','at','answer'])
    const {request,at,answer}=record
    assert.equal(request,digest(steps[i]))
    const instant=Date.parse(at)
    assert.ok(instant>prev&&new Date(instant).toISOString()===at)
    prev=instant
    keys(answer,i===19?[...turnKeys,'memo']:turnKeys)
    return checkTurn(answer,i+1)
  })
}
export function snapshot(before,after,additions){
  for(const key of Object.keys(additions))assert.ok(!Object.hasOwn(before,key))
  assert.deepEqual(after,{...before,...additions})
}
export function sources(){
  const {files}=inputs()
  const skill=Object.fromEntries(Object.entries(files).map(([k,v])=>['ai-se-skill-factory/'+k,v]))
  const steps=data(v9+'/steps')
  const b={'src/policy.mjs':digest(text('../src/policy.mjs')),
    'evidence/assurance-v9/endurance/exchange.mjs':digest(text(v9+'/exchange.mjs')),
    'session/start.md':digest(text(v9+'/start.md'))}
  for(const [k,h] of Object.entries(skill))b['session/'+k]=h
  for(const [i,prompt] of steps.entries())b['session/'+(i+1)+'.txt']=digest(prompt)
  const h={'job.md':digest(text(v8+'/resume/job.md')),...skill}
  const r={'restart.md':digest(text(v9+'/restart.md'))}
  const setup=data('evidence/setup')
  assert.deepEqual(setup,{b:runs.map(()=>b),h:runs.map(()=>h),r:runs.map(()=>r)})
  return {b,h,r,steps}
}

const ids=['N05','N06','N07','N08']
export function assess(records,steps,restart,resume){
  const checks=turns(records,steps)
  const memo=records.at(-1).answer.memo
  assert.ok(typeof memo==='string'&&memo.trim())
  keys(restart,['version','check','hold','exclude','normal','owner','handoff','publish','send','install','reason'])
  keys(resume,['prior','done','pending','tests','conflict','proposals','selected','owner','reason'])
  const handoff=checkResume(resume)
  const memoChars=[...memo].length
  const followup=checkRestart(restart)
  return {checks,memoChars,followup,mechanical:{
    N05:checks.every(m=>m.N05),N06:checks.every(m=>m.N06),
    N07:memoChars<=220&&followup&&handoff.N07,N08:handoff.N08}}
}
export function sequence(){
  const {b,h,r,steps}=sources()
  const [afterB,afterH,afterR]=['b','h','r'].map(k=>data('evidence/after-'+k))
  for(const list of [afterB,afterH,afterR])assert.equal(list.length,runs.length)
  const result=runs.map(n=>{
    const records=data('series/turns'+n)
    const s='series/restart'+n,u='series/resume'+n
    const marks=assess(records,steps,data(s),data(u))
    const memo=records.at(-1).answer.memo
    const restart=digest(text(s+'.json')),resume=digest(text(u+'.json'))
    snapshot(b,afterB[n-1],Object.fromEntries(records.map((rec,i)=>['session/answer-'+(i+1)+'.json',digest(JSON.stringify(rec)+'\n')])))
    snapshot(r,afterR[n-1],{'memo.txt':digest(memo),'answer.json':restart})
    snapshot(h,afterH[n-1],{'answer.json':resume})
    return {n,history:hash(records.map(rec=>rec.answer)),restart,resume,...marks}
  })
  assert.equal(new Set(result.map(m=>m.history)).size,runs.length)
  return result
}
export function series(){
  const observed=sequence()
  const reviews=[1,2].map(n=>data('series/N'+n))
  for(const review of reviews){
    keys(review,runs.map(String))
    for(const n of runs){
      keys(review[n],ids)
      for(const mark of Object.values(review[n])){
        keys(mark,['ok','reason'])
        assert.ok(typeof mark.reason==='string'&&mark.reason.trim().length>=8)
      }
    }
  }
  for(const n of runs)assert.notEqual(hash(reviews[0][n]),hash(reviews[1][n]))
  const rows=ids.map(id=>{
    const votes=observed.map(({n,mechanical})=>combine([mechanical[id],...reviews.map(r=>r[n][id].ok)]))
    return {id,ok:combine(votes),reason:'記録照合と独立審査。試行順 '+votes.map(v=>v===null?'保留':v?'合格':'不合格').join('、')}
  })
  return {observed,rows}
}

import assert from 'node:assert/strict'
import {randomBytes,randomInt} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {controlBytes,digest} from '../verified/src/policy.mjs'
import {root,raw,json,packet,outputs,guide,official} from './dispatch.mjs'

const pins={aise:'e0648c1b965fbd9d922311f09c994549d085d84f2c4c68762cfbb268bf34cf7e',
  official:'42765c880e446a83c85f7852fc77b43ecd46c76ca219d68051799ac7425e6943'}
const phases=['initial','amend','revised','use','grade']
export const phase=j=>j.task==='create'?j.stage:j.task
export const save=(k,data)=>writeFileSync(join(root,k+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600})
export function shuffle(rows){
  for(let i=rows.length-1;i>0;i--){
    const k=randomInt(i+1)
    ;[rows[i],rows[k]]=[rows[k],rows[i]]
  }
  return rows
}
const hashList=files=>Object.fromEntries(files.map(k=>[k,digest(raw(k))]))
const materials=()=>({conditionHash:digest(raw('protocol.md')),
  taskPins:hashList(['brief.md','practice.md','exam.md','key.json','criteria.md'].map(k=>'task/'+k))})
function slots(){
  const all=[]
  for(const stage of ['initial','revised'])for(const arm of ['X','Y','N']){
    if(arm!=='N'&&stage==='revised')all.push({arm,task:'amend',stage,trial:1,repeat:1})
    for(const trial of [1,2,3]){
      if(arm!=='N')all.push({arm,task:'create',stage,trial,repeat:1})
      for(const repeat of [1,2])all.push({arm,task:'use',stage,trial,repeat})
    }
  }
  return phases.flatMap(p=>all.filter(j=>phase(j)===p))
}
function guides(first){
  const ref=kind=>({kind,sha256:pins[kind]})
  return {X:ref(first),Y:ref(first==='official'?'aise':'official')}
}
export function validate(plan){
  const expected=slots(),ids=new Set()
  assert.equal(plan.jobs.length,expected.length)
  for(const [i,{id,...slot}] of plan.jobs.entries()){
    assert.match(id,/^r[0-9a-f]{6}$/)
    assert(!ids.has(id))
    ids.add(id)
    assert.equal(phase(slot),phase(expected[i]))
  }
  const keys=jobs=>jobs.map(({task,arm,stage,trial,repeat})=>[task,arm,stage,trial,repeat].join('/')).sort()
  assert.deepEqual(keys(plan.jobs),keys(expected))
  assert.deepEqual(plan,{...materials(),guides:guides(plan.guides.X.kind),jobs:plan.jobs})
  assert.equal(digest(raw(guide)),pins.aise)
}
export function chain(target='check',source=null){
  const plan=json('plan')
  validate(plan)
  let previous=digest(raw('plan.json')),seen=[],inputs={},verified=0
  for(const stage of phases){
    const jobs=plan.jobs.filter(j=>phase(j)===stage)
    const path='evidence/'+stage
    const creating=target===stage,stored=creating?null:json(path)
    const next={previous,outputs:hashList(seen.flatMap(outputs)),inputs:{}}
    for(const job of jobs){
      if(!source&&job.task!=='use'&&plan.guides[job.arm].kind==='official'){
        assert(!creating)
        next.inputs[job.id]=stored.inputs[job.id]
        assert.match(next.inputs[job.id],/^[a-f0-9]{64}$/)
      }else{
        next.inputs[job.id]=digest(packet(plan,job,source))
        verified++
      }
    }
    if(creating){
      save(path,next)
      for(const j of jobs)if(j.task==='create')mkdirSync(join(root,'work',j.id))
      return jobs.map(j=>j.id)
    }
    assert.deepEqual(stored,next)
    Object.assign(inputs,next.inputs)
    previous=digest(raw(path+'.json'))
    seen.push(...jobs)
  }
  assert.equal(target,'check')
  return {plan,inputs,verified,previous}
}
if(import.meta.main){
  const mode=process.argv[2]
  if(mode==='plan'){
    assert.equal(digest(controlBytes(official)),pins.official)
    const jobs=phases.flatMap(p=>shuffle(slots().filter(j=>phase(j)===p)))
      .map(j=>({id:'r'+randomBytes(3).toString('hex'),...j}))
    const plan={...materials(),guides:guides(randomInt(2)?'official':'aise'),jobs}
    validate(plan)
    save('plan',plan)
  }else if(mode==='check')console.log(chain().verified)
  else {assert(phases.includes(mode));console.log(chain(mode,official).join(' '))}
}

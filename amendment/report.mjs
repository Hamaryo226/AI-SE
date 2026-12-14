import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {digest,parseJson} from '../governed/src/policy.mjs'
import {parseTrialJson} from '../governed/src/trial-json.mjs'
import {visible} from '../governed/src/witness.mjs'
import {plan} from './plan.mjs'
import {sample,trace} from './graph.mjs'
import {score} from './score.mjs'
import {binding,joinMeasurements} from './meter.mjs'

const file=path=>readFileSync(new URL(path,import.meta.url))
const hash=value=>digest(JSON.stringify(value))
const json=path=>parseTrialJson(file(path+'.json'))
const list=file('inputs.sha256')
assert.equal(digest(list),'64a14e413cbe668f05abec22a34b4468983af2b0f60c2fe50ca25eb8b5769f32')
for(const line of list.toString().trim().split('\n')){
  const [pin,name]=line.split('  amendment/')
  assert.equal(digest(file(name)),pin)
}
const rubric=digest(file('review.md'))
assert.equal(rubric,'d3e7b4d01481fc2adffdf68b2c82decae11013a615e5d990fe6f449c63ff4fa6')
const input=json('example/input'),{notice,...base}=input
assert.deepEqual(base,json('example/normal'))
const baseline=json('example/baseline'),gold=json('example/gold')
const result=plan(input),impacts=trace(sample)
for(const row of impacts.rows){
  assert.deepEqual([row.project,row.requirement,row.from,row.to,row.notice],
    [result.project,result.request,result.original,result.target,result.notice])
}
assert.deepEqual(result.rows.map(({id,before},i)=>({id,decision:before,display:before==='old'?input.rows[i].legacy:null})),baseline)
assert.deepEqual(result.rows.map(({id,decision,display})=>({id,decision,display})),gold.map(({reason,...rest})=>rest))
const tasks=['normal','revised'],trials=[1,2,3]
const ids=tasks.flatMap(phase=>trials.map(trial=>phase+'-'+trial))
function index(rows){
  assert.deepEqual(rows.map(x=>x.id).sort(),ids)
  return Object.fromEntries(rows.map(x=>[x.id,x]))
}
const reviewers=[1,2].map(i=>{
  const bytes=file('evidence/reviewer-'+i+'.json'),details=json('evidence/check-'+i)
  assert.equal(details.reviewer,'J'+i)
  assert.equal(details.sheet,digest(bytes))
  const notes=index(details.notes)
  assert.equal(new Set(details.notes.map(n=>n.row)).size,6)
  for(const {row,reason} of details.notes)assert.ok(gold.some(r=>r.id===row)&&visible(reason))
  return {reviewer:details.reviewer,marks:index(parseTrialJson(bytes)),notes}
})
const pins={normal:'dbca6276ba65c89a09e7a77c13a96d66a86432fa1f28372af7cd9d1b2b770fca',
  revised:'96960945062d7f8539aa5e83365057c644176ea17b4e8ae088f1368f622f2989'}
const reviewed={normal:'c32aa90b5feaf23ceaefcd19b2fa4c93285236397fad2a4cd9c76c0a280fe9c5',
  revised:'475cfcc73f8f67de30f974b33ea0dfc71a426218988a15cb279cd81831d89676'}
const series={},summary={}
for(const phase of tasks){
  const normal=phase==='normal',expected=normal?baseline:gold
  const task=file('example/'+(normal?'normal':'task')+'.md')
  const data=file('example/'+(normal?'normal':'input')+'.json')
  const runs=trials.map(trial=>{
    const id=phase+'-'+trial,output=file('answers/'+id+'.json')
    const outcome=score(parseJson(output),expected,baseline)
    const bound=binding({phase,step:'use',trial,task,data,guide:null,previous:null,conditions:file('conditions.json'),output})
    const reviews=reviewers.map(({reviewer,marks,notes})=>{
      const mark=marks[id]
      assert.deepEqual(Object.keys(mark).sort(),['checked','id','issues','sha256'])
      assert.equal(mark.checked,expected.length)
      assert.equal(mark.sha256,bound.output)
      assert.ok(Array.isArray(mark.issues))
      const issues=mark.issues.map(x=>{
        assert.ok(expected.some(r=>r.id===x.id)&&visible(x.reason))
        return x.id
      }).sort()
      assert.equal(new Set(issues).size,issues.length)
      return {reviewer,issues,evidence:hash([rubric,mark,notes[id]])}
    })
    const disputed=expected.map(r=>r.id).filter(k=>reviews[0].issues.includes(k)!==reviews[1].issues.includes(k))
    const rejected=reviews[0].issues.filter(k=>reviews[1].issues.includes(k))
    const quality=!outcome.exact||rejected.length?false:disputed.length?null:true
    return {id,binding:bound,outcome,reviews,disputed,rejected,quality,
      score:hash([bound,hash(expected),outcome,reviews,quality])}
  })
  const meter=joinMeasurements(runs.map(({binding,score,quality})=>({binding,score,quality})),
    file('evidence/'+phase+'.json'),pins[phase],[null,null,null],
    file('evidence/grades-'+phase+'.json'),reviewed[phase])
  series[phase]={runs,meter}
  summary[phase]={answers:runs.length,correct:runs.filter(r=>r.quality===true).length,
    disputed:runs.filter(r=>r.disputed.length).length,
    exactRows:runs.reduce((sum,r)=>sum+r.outcome.correct,0),measured:meter.complete}
}
summary.changed=result.changed
summary.held=result.held
summary.impacts=impacts.counts
summary.unresolved=impacts.held
console.log(JSON.stringify({summary,plan:result,planHash:hash(result),impacts,series,
  humanAcceptance:'pending',comparisonApproved:false,publicationApproved:false}))

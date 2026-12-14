import assert from 'node:assert/strict'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {sha} from '../audit/package.mjs'
import {reference,solve} from '../trials/lease.mjs'
import {combine,criteria,summarize} from '../trials/common.mjs'
import {compare,panel,stronger} from '../retake/score.mjs'
import {format} from '../retake/packets.mjs'
import {rerun} from '../retake/variant.mjs'
import {trace,reconcile} from '../retake/trace.mjs'
import {data,read,packets,root} from './packets.mjs'
import {checkMovements} from './flows.mjs'
import {exercisePass} from './gate.mjs'
import {controls} from './controls.mjs'

const previous=data('../retake/results.json')
for(const k of ['assignment.md','exam.md','brief.md','instruction.md','J.json','M.json']){
  assert.equal(read('inputs/'+k),read('../retake/next/inputs/'+k))
}
const body=read('inputs/guide.md')
assert.equal(body,read('proposal/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md'))
const verified=JSON.parse(execFileSync(process.execPath,[join(root,'../ridge/ai-se.mjs'),'verify-revision',
  join(root,'inputs/revision.json'),join(root,'proposal')],{timeout:30000}))
assert.deepEqual(verified.versionReview,{previous:'0.16.27',candidate:'0.16.40',needsNewLabel:false,publicationApproved:false})
assert.equal(sha(body),verified.sha256)
assert.ok(verified.staticChecksPassed&&!verified.publicationApproved)
const oldGuide=read('../retake/next/inputs/guide.md').split('\n')
const changed=body.split('\n').flatMap((s,i)=>s===oldGuide[i]?[]:[i+1])
assert.deepEqual(changed,[8,31])
assert.equal(oldGuide.length,body.split('\n').length)

const ids={J:packets('J'),M:packets('M')}
const grades={},disputes=[]
for(const letter of ['J','M']){
  const all=[previous.before,previous.after].flatMap(v=>v.assessment.codes[letter])
  assert.equal(new Set(all.concat(ids[letter]).map(t=>t.sha)).size,9)
  assert.deepEqual(criteria(letter),data('inputs/'+letter+'.json'))
  const votes=panel(letter,ids[letter],[1,2].map(i=>data('reviews/'+letter+i+'.json')))
  grades[letter]=votes.marks
  disputes.push(...votes.disagreements)
}
const checks=stronger(ids.J,[1,2].map(i=>data('reviews/extra'+i+'.json')))
const fields=['dispatch','hold','exclude']
function prepare(name,expected,prior){
  const src=read(name),table=trace(src),answers=table.map(r=>r.answer)
  assert.deepEqual(answers,solve(src))
  assert.deepEqual(answers,expected.cases.map(({basis,...row})=>row))
  assert.deepEqual(answers,prior)
  return {table,expected,answers}
}
const normal=prepare('inputs/exam.md',reference(),previous.after.assessment.correct)
const alternate=prepare('../retake/alternate/exam.md',rerun(),previous.variant)
function observe(key,file){
  const raw=read(file)
  const {marks,clean,exact,differences}=compare(raw,key.expected)
  const deltas=reconcile(key.table,raw)
  const flow=checkMovements(key.answers,data(file).cases,'A',fields)
  assert.equal(exact===12,deltas.length===0)
  assert.equal(flow.ok,!deltas.some(r=>r.kind==='区分差'))
  return {sha256:sha(raw),marks,exact,clean,differences,deltas,flow,ok:clean&&exact===12&&flow.ok&&Object.values(marks).every(v=>v===true)}
}
const trials=[1,2,3].map(n=>{
  const dir='records/'+n+'/'
  const doc=read(dir+'SKILL.md'),note=read(dir+'note.md')
  const admission=format(doc,note)
  if((doc+note).includes('ruling/'))admission.ok=false
  const original=observe(normal,dir+'answer.json'),extra=observe(alternate,dir+'alternate.json')
  const marks={...grades.J[n],...original.marks,...grades.M[n]}
  if(!original.clean)marks.M08=false
  const examples=controls(n)
  const strong=combine([checks[n-1].ok,examples.ok])
  return {n,admission,marks,original,extra,examples,strong}
})
const rows=criteria('JKLM').map(({id,check,pass,critical},i)=>{
  const prior=previous.after.assessment.rows[i]
  assert.equal(prior.id,id)
  const states=trials.map(t=>t.marks[id])
  return {id,check,pass,critical,prior:prior.ok,states,ok:combine(states)}
})
const summary=summarize(rows)
const recovered=rows.filter(r=>r.prior===false&&r.ok===true).map(r=>r.id)
const regressed=rows.filter(r=>r.prior===true&&r.ok===false).map(r=>r.id)
const passed=exercisePass(rows,trials,disputes)
const result={assessment:'0.16.40',baseline:'0.16.39',verified,changed,ids,checks,disputes,trials,rows,summary,recovered,regressed,passed,
  integrated:false,publicationApproved:false,formalComparison:false,fieldExecution:false,humanAcceptance:'pending'}
console.log(JSON.stringify(result))

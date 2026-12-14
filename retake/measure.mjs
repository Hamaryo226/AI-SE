import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {sha} from '../audit/package.mjs'
import {controls} from './controls.mjs'
import {newControls} from './next/controls.mjs'
import {score,compare} from './score.mjs'
import {read,root} from './packets.mjs'
import {trace,reconcile} from './trace.mjs'
import {rerun} from './variant.mjs'

const candidate='next/proposal/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md'
assert.equal(read(candidate),read('next/inputs/guide.md'))
assert.equal(sha(read('inputs/guide.md')),'bd1ce6d4c8e13242900f55134b84a4ea5c97c4769faac34e5d863aeebadde777')
assert.equal(sha(read(candidate)),'2037ba2d5962fe51c5daad2b1b680fa100ef0fc8c4583785c346c7f7c4ae0aa0')
const guides=['inputs/guide.md','next/inputs/guide.md'].map(k=>read(k).split('\n'))
assert.equal(guides[0].length,guides[1].length)
const changed=guides[0].flatMap((v,i)=>v===guides[1][i]?[]:[i+1])
assert.equal(changed.length,2)
const verified=JSON.parse(execFileSync(process.execPath,[join(root,'../ridge/ai-se.mjs'),'verify-revision',
  join(root,'next/revision.json'),join(root,'next/proposal')],{timeout:30000}))
assert.deepEqual(verified.versionReview,{previous:'0.16.27',candidate:'0.16.39',needsNewLabel:false,publicationApproved:false})
assert.ok(verified.staticChecksPassed&&!verified.publicationApproved)
for(const k of ['brief.md','assignment.md','instruction.md','exam.md','J.json','M.json']){
  assert.equal(read('../ascent/inputs/'+k),read('inputs/'+k))
  assert.equal(read('inputs/'+k),read('next/inputs/'+k))
}
const key=rerun()
const originalTrace=trace(read('inputs/exam.md')),variantTrace=trace(read('alternate/exam.md'))
assert.deepEqual(variantTrace.map(r=>r.answer),key.cases.map(({basis,...v})=>v))
const stages=['','next/'].map((folder,i)=>{
  const assessment=score(folder)
  assert.deepEqual(originalTrace.map(r=>r.answer),assessment.correct)
  const originalDeltas=assessment.runs.map(t=>reconcile(originalTrace,read(folder+'records/'+t.n+'/answer.json')))
  assert.deepEqual(originalDeltas.map(a=>a.length===0),assessment.runs.map(t=>t.exact===12))
  const replay=[1,2,3].map(i===0?controls:newControls)
  const sensitivity=[1,2,3].map(n=>{
    const bytes=read(folder+'records/'+n+'/alternate.json')
    const {marks,exact,clean,differences}=compare(bytes,key)
    const deltas=reconcile(variantTrace,bytes)
    assert.equal(deltas.length===0,exact===12)
    return {n,marks,exact,clean,differences,deltas,ok:clean&&exact===12&&Object.values(marks).every(v=>v===true)}
  })
  const strict=assessment.checks.every(c=>c.ok===true)&&replay.every(r=>r.ok===true)
  const passed=assessment.admitted&&assessment.summary.pass===32&&strict&&sensitivity.every(t=>t.ok)&&!assessment.disagreements.length
  return {guide:sha(guides[i].join('\n')),assessment,originalDeltas,replay,strict,sensitivity,passed}
})
for(const key of ['J','M'])assert.equal(new Set(stages.flatMap(s=>s.assessment.codes[key].map(t=>t.sha))).size,6)
const [before,after]=stages
const transitions=before.assessment.rows.map(({id,ok},i)=>{
  const updated=after.assessment.rows[i]
  assert.equal(id,updated.id)
  return {id,previous:ok,current:updated.ok}
}).filter(t=>t.previous!==t.current)
const result={version:'0.16.39',verified,changed,originalTrace,variantTrace,before,after,transitions,variant:key.cases.map(({basis,...v})=>v),
  integrated:false,priorLedgerUnchanged:true,humanAcceptance:'pending',formalComparison:false,fieldExecution:false,publicationApproved:false}
console.log(JSON.stringify(result))

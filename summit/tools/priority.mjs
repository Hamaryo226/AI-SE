// Reconcile the two pinned studies with the shipped authoring guide.
// Only data are read from the studies. No code in the archives runs here.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base,release} from '../src/distribution.mjs'
import {digest,parseJson,controlBytes} from '../src/policy.mjs'
import {unpack} from '../office/package.mjs'

const archives={
  'AI-SE-0.16.26-reassess.zip':'b5a2a343eb7099bf4bfc0f416eab4f464e4ecf456223a54f705954bea9bad389',
  'AI-SE-0.16.28-allocation.zip':'7c81da2a5e1a3b23ad08370b026aa49ff36fac9ea01de1350517596504ea5389'
}
const all=o=>Object.values(o).every(v=>v===true)
const measure=states=>states.filter(v=>v===true).length
const names={body:'SKILL.md',note:'note.md',answer:'answer.json'}
function observe(files,folder,hashes){
  for(const [key,name] of Object.entries(names))
    assert.equal(digest(files.get(folder+'/'+name)),hashes[key],folder+'/'+name)
}
function lease(files,folder,trial){
  const observations=trial.observations
  assert.deepEqual(observations.map(o=>o.n),[1,2,3])
  const ids=[...'JKLM'].flatMap(l=>Array.from({length:8},(_,i)=>l+'0'+(i+1)))
  assert.deepEqual(trial.rows.map(r=>r.id),ids)
  for(const row of trial.rows){
    assert.deepEqual(row.states,observations.map(o=>o.marks[row.id]))
    assert.equal(row.ok,row.states.every(s=>s===true))
  }
  for(const o of observations){
    observe(files,'reassess/'+folder+'/'+o.n,o)
    const classified=ids.filter(k=>/^[KL]/.test(k)).every(k=>o.marks[k]===true)
    assert.equal(o.classification,classified)
  }
  return {exact:measure(observations.map(o=>o.classification)),passed:measure(trial.rows.map(r=>r.ok)),
    failures:trial.rows.filter(r=>!r.ok).map(r=>r.id)}
}
function fair(files,study,group){
  const rows=study.rows.filter(r=>r.group===group)
  assert.deepEqual(rows.map(r=>r.round),[1,2,3])
  const expected=parseJson(files.get('allocation/task/expected.json'))
  for(const r of rows){
    const dir='allocation/work/'+r.id
    observe(files,dir,r.hashes)
    const answer=parseJson(files.get(dir+'/answer.json'))
    assert.deepEqual(answer.cases.map(x=>x.id),['A','B','C'])
    for(const [i,reference] of expected.cases.entries())
      for(const key of ['selected','wait','hold','excluded'])
        assert.deepEqual(answer.cases[i][key],reference[key])
    assert.equal(Object.keys(r.checks).length,22)
    assert.equal(Object.keys(r.writing).length,11)
    assert.ok(all(r.checks)&&all(r.writing)&&r.complete&&r.authorOK)
    assert.equal(r.disagreements.length,0)
  }
  return {complete:rows.length,arrays:rows.length*12}
}
export function reconcile(directory){
  const [a,b]=Object.entries(archives).map(([name,hash])=>{
    const bytes=controlBytes(join(directory,name))
    assert.ok(bytes&&digest(bytes)===hash,'審査資料の指紋不一致 '+name)
    return unpack(bytes)
  })
  const guide='skills/ai-se-skill-factory/SKILL.md'
  const candidate='reassess/repair/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md'
  const current=controlBytes(join(base,guide))
  const previous=controlBytes(join(base,'evidence/priority/current.md'))
  assert.ok(current.equals(a.get(candidate))&&current.equals(b.get(candidate)))
  assert.ok(previous.equals(b.get('harbor/'+guide)))
  const reassess=parseJson(a.get('reassess/evidence/results.json'))
  const study=parseJson(b.get('allocation/results.json'))
  const before=lease(a,'lease',reassess.business.exercise)
  const after=lease(a,'repair',reassess.comparison.trial)
  const old=fair(b,study,'current'),updated=fair(b,study,'proposal')
  return {release,archives,previous:digest(previous),candidate:digest(current),
    exchange:{before,after},allocation:{before:old,after:updated},
    liveProducts:false,humanAcceptance:'pending',publicationApproved:false}
}
if(import.meta.main){
  assert.equal(process.argv.length,3,'node tools/priority.mjs ZIP_DIR')
  console.log(JSON.stringify(reconcile(process.argv[2]),null,2))
}

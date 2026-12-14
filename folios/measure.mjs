import assert from 'node:assert/strict'
import {evaluate} from './check.mjs'
import {replayMemos} from './memos.mjs'
import {inspectSkill} from '../ridge/src/skill-review.mjs'
import {join} from 'node:path'
const guide=inspectSkill(join(import.meta.dirname,'../trial/skills/ai-se-skill-factory'))
assert.equal(guide.staticChecksPassed,true)
assert.equal(guide.publicationApproved,false)
const result=evaluate(),memos=replayMemos()
assert.deepEqual(memos.map(m=>m.draft),[...'ABC'])
const counts={A:4,B:5,C:5}
for(const m of memos){
  assert.equal(m.cases.length,counts[m.draft])
  assert.equal(new Set(m.cases.map(t=>t.name+"/"+t.fault)).size,m.cases.length)
  assert.equal(m.ok,m.cases.every(c=>c.ok===true)&&m.mismatches.length===0)
}
const passed=result.passed&&memos.every(r=>r.ok===true)
console.log(JSON.stringify({assessment:'0.16.38',baseline:'0.16.35',subject:'0.16.37 第2稿',guide,result,memos,passed,
  humanAcceptance:'pending',formalComparison:false,fieldExecution:false,publicationApproved:false}))

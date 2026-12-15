import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {parseTrialJson as parse} from '../ridge/src/trial-json.mjs'
import {score,read} from './score.mjs'
import {panel} from './panel.mjs'
import {folioControls} from './folio-controls.mjs'
import {meterControls} from './meter-controls.mjs'

assert.equal(process.versions.node.split('.')[0],'24')
const saved=file=>parse(read('evidence/'+file))
for(const name of ['inputs','drafts-d','drafts-f','answers','reviews']){
  for(const line of read('evidence/'+name+'.sha256').toString().trim().split('\n')){
    const [sha,path]=line.split('  ')
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),sha,path)
  }
}
const scored=score()
assert.deepEqual(scored,saved('scores.json'))
assert.ok(scored.all)
const {node,...independent}=parse(execFileSync(process.execPath,['g3/review/answers.mjs']))
const {node:prior,...reference}=parse(read('review/answers.json'))
assert.deepEqual(independent,reference)
assert.ok(independent.passed)
assert.deepEqual(independent.cases.map(c=>c.id),scored.trials.map(t=>t.id))
assert.ok(independent.cases.every(c=>c.impactMatches&&c.checks.length===2&&c.checks.every(t=>t.ok)))
const judged=panel(...['one','two'].map(id=>parse(read('review/'+id+'.json'))))
assert.deepEqual(judged,saved('panel.json'))
assert.ok(judged.all)
const d=meterControls(),f=folioControls()
assert.deepEqual(d,saved('meter-controls.json'))
assert.deepEqual(f,saved('folio-controls.json'))
assert.equal(d.length,26)
assert.equal(f.length,9)
const ruling=JSON.parse(execFileSync(process.execPath,['ruling/run.mjs','check']))
assert.deepEqual(ruling,saved('ruling.log'))
assert.deepEqual(ruling.summary,{pass:32,fail:0,pending:0})
assert.equal(ruling.passed,true)
const total=prefix=>scored.trials.filter(t=>t.id.startsWith(prefix)).flatMap(t=>t.answers)
  .reduce((s,a)=>s+a.count,0)
assert.equal(total('D'),78)
assert.equal(total('F'),72)
console.log(JSON.stringify({id:'G3-1',guide:'0.16.40',commit:'871f47845758076e4bc77951b59558d6d4ff6b71',
  environment:[process.version,process.platform,process.arch],drafts:scored.trials.length,
  observations:{meter:total('D'),folio:total('F')},reviewsAgreed:judged.rows.length,
  independentAnswers:independent.cases.flatMap(c=>c.checks).length,
  meterControls:d.length,meterDifferences:d.filter(c=>c.distinguishable).length,
  folioPairs:f.length,exchange:ruling.summary,publicRegression:true,humanAcceptance:'pending'},null,2))

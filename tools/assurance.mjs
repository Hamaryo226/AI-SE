// Combine separately scoped results; never substitute a desk decision for a product event.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {read} from '../src/policy.mjs'
import {base} from '../src/distribution.mjs'
import {summarizeQuality} from '../src/skill-quality.mjs'
import {study} from './quality-study.mjs'
import {endurance} from './endurance.mjs'
import {desk} from './desk-routing.mjs'
import {recheck} from './desk-recheck.mjs'
import {payloadReview} from './payload-review.mjs'
import {sprintAssurance} from '../src/sprint-assurance.mjs'
import {hookAssurance} from './hook-assurance.mjs'
const saved=name=>read(join(base,'evidence',name==='hook-coverage'?'runtime-v15':'',name+'.json'))
export function includeReview(run,review){
  assert.equal(review.length,3)
  for(const [i,row] of review.entries()){
    const t=run.trials[i]
    for(const key of ['n','historyHash','restartHash'])assert.equal(row[key],t[key])
    for(const key of ['instructionsKept','revisionKept','handoverKept'])assert.equal(typeof row[key],'boolean')
    assert.ok(typeof row.basis==='string'&&row.basis.trim())
  }
  return {N05:run.N05&&review.every(r=>r.instructionsKept),N06:run.N06&&review.every(r=>r.revisionKept),
    restart:run.restart&&review.every(r=>r.handoverKept)}
}
export function assurance(){
  const prior=study()
  assert.deepEqual(prior,saved('factory-v8/results'))
  const series=endurance(),routing=desk(),retry=recheck(),payload=payloadReview()
  const sprint=sprintAssurance(),hooks=saved('hook-assurance')
  for(const [key,value] of Object.entries({'sprint-assurance':sprint,'runtime-v15/hook-assurance':hookAssurance(),
    'assurance-v9/endurance':series,'assurance-v9/desk':routing,'assurance-v9/recheck/results':retry,
    'assurance-v9/payload-review':payload}))assert.deepEqual(value,saved(key))
  const long=includeReview(series,saved('assurance-v9/endurance/review'))
  const rows=prior.profiles.r.rows.map(({id,ok,reason})=>['N05','N06'].includes(id)?
    {id,ok:long[id],reason:'ローカルの20回連続試験×3。記録と独立審査は endurance/ を参照'}:{id,ok,reason})
  const updated=summarizeQuality(rows)
  const events=Object.values(hooks.hooks).flat()
  const matrix=saved('assurance-v9/matrix')
  assert.equal(matrix.corpus,routing.corpus)
  return {release:'0.9.0',publicationApproved:false,
    skillFactory:{bundle:series.bundleHash,source:'0.8 審査候補。過去の106項目と今回のN05、N06。製品運用の承認を含まない。',
      total:updated.total,decision:updated.decision,criticalFailures:updated.critical,
      pending:updated.rows.filter(r=>r.ok===null).map(r=>r.id),additional:long},
    model:{sprints:sprint.sprints.length,skills:Object.keys(sprint.versions.skills).length,roles:Object.keys(sprint.versions.roles).length,
      accepted:sprint.normal.accepted,detected:sprint.faults.filter(f=>f.detected.status==='held').length,
      restored:sprint.faults.filter(f=>f.retest.sha256===sprint.normal.sha256).length},
    adapters:{events:events.length,denied:events.filter(e=>e.observed==='deny').length,
      warnings:events.filter(e=>e.observed==='warning').length,requests:hooks.requests.length},
    desk:{matching:routing.matching,total:routing.total,counts:routing.counts,
      followup:Object.fromEntries(Object.entries(retry.variants).map(([k,v])=>[k,v.trials.map(r=>({replay:r.replay,transfer:r.transfer}))]))},
    field:{environments:matrix.matrix.length,planned:matrix.planned,observed:matrix.matrix.reduce((n,r)=>n+r.observed,0),
      productTriggerRate:null,codex:{explicitAndControl:payload.runs,hookTrusted:payload.hookTrusted,inputBytes:{single:payload.selected,all:payload.all},
        tokens:payload.tokens,cost:payload.cost}}}
}
if(import.meta.main)console.log(JSON.stringify(assurance(),null,2))

import assert from 'node:assert/strict'
import {join} from 'node:path'
import {verifyRevision} from '../harbor/src/revision.mjs'
import {totals} from '../src/portfolio.mjs'
import {data,pin} from './review.mjs'
import {lease} from './lease.mjs'
import {examples} from './priority.mjs'

export function compareCandidate(baseline){
  const evidence=pin('observations','034533481077a97231dd6e7e64a32457e8fcdaf53d442a452b9d2e0ff48469f8')
  const inspection=verifyRevision(data('repair/request'),join(import.meta.dirname,'repair'))
  assert.ok(inspection.staticChecksPassed&&!inspection.publicationApproved)
  assert.equal(inspection.bundles.previous,data('inputs/labels').F.harbor.bundle)
  assert.deepEqual(inspection.versionReview,{
    previous:'0.16.10',candidate:'0.16.27',needsNewLabel:false,publicationApproved:false})
  const trial=lease('repair')
  for(const key of ['body','answer','note']){
    const all=[...baseline.observations,...trial.observations].map(x=>x[key])
    assert.equal(new Set(all).size,6)
  }
  function stats(exercise,folder){
    return {total:totals(exercise.rows),exact:exercise.observations.filter(r=>r.classification).length,
      outstanding:exercise.rows.filter(r=>r.ok!==true).map(r=>r.id),diagnostics:examples(folder)}
  }
  const before=stats(baseline,'lease'),after=stats(trial,'repair')
  return {evidence,inspection,before,after,trial,integrated:false,publicationApproved:false}
}

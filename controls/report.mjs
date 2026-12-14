import assert from 'node:assert/strict'
import {history,crosswalk,bytes} from './ledger.mjs'
import {office as replay} from './office.mjs'
import {hook} from './hook.mjs'
import {guarded} from './preview.mjs'
import {assess} from './resources.mjs'
import {routing as route} from './routing.mjs'

export function report(){
  const {remaining,gates}=history()
  const rows=crosswalk(remaining)
  const direct=hook(),candidate=guarded(),office=replay(),routing=route()
  assert.deepEqual([...routing.environments].sort(),gates.field.map(r=>r.id).sort())
  const pairIds=group=>group.pairs.map(r=>r.product+'-'+r.extension)
  assert.deepEqual(pairIds(candidate),pairIds(direct))
  assert.equal(new Set(pairIds(candidate)).size,6)
  for(const [i,pair] of candidate.pairs.entries()){
    assert.deepEqual(pair.valid,direct.pairs[i].valid)
    assert.equal(direct.pairs[i].prevention,'未阻止')
    assert.equal(pair.prevention,'阻止')
  }
  const planHash='272d3327714f34247906197544b9cfe7aee62ffee1b20c14f11510fcf2deebd0'
  const resource=name=>assess(bytes('inputs/plan'),planHash,bytes('inputs/'+name))
  const resources={sample:resource('sample'),empty:resource('empty')}
  assert.equal(resources.sample.reviewable,true)
  assert.ok(Object.values(resources.empty.metrics).every(r=>r.ok===null))
  for(const row of rows){
    if(row.id.startsWith('DOC-')){
      const c=office.cases.find(c=>c.id===row.id)
      assert.equal(c.pair.status,'不合格')
      assert.equal(c.result,'不合格')
    }
    if(row.trace.startsWith('resources.'))assert.ok(row.id.endsWith(row.trace.split('.').at(-1)))
  }
  const summary={previousOpen:rows.length,closed:rows.filter(r=>r.closed).length,
    products:gates.products,office:{recorded:office.measured,total:office.required,sharedErrors:office.sharedErrors,detected:office.detected},
    synthetic:{permissionPairs:gates.pairs.length,postWarnings:direct.summary.warnings,
      directPrevented:direct.summary.prevented,candidatePrevented:candidate.prevented,validWrites:candidate.validWrites},
    natural:{recorded:routing.completed,planned:routing.planned},humanAcceptance:'pending',publicationApproved:false}
  return {summary,rows,gates,direct,candidate,office,resources,routing}
}
if(import.meta.main)console.log(JSON.stringify(report(),null,2))

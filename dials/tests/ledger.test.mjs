import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {data} from '../oracle.mjs'
import {evaluate} from '../judge.mjs'
import {integrate} from '../ledger.mjs'
const actual=evaluate()
const {rows,summary,csv}=integrate(actual)

test('旧判定、全原票、二段階の改訂を再照合し、旧版に改善案の得点を移さない',()=>{
  assert.deepEqual(actual,data('results.json'))
  assert.deepEqual(rows,data('ledger.json'))
  assert.deepEqual(summary,data('summary.json').summary)
  assert.equal(csv,readFileSync(new URL('../ledger.csv',import.meta.url),'utf8'))
  assert.equal(summary.total.designed,908)
  assert.equal(rows.find(r=>r.id.endsWith('-J08')).before.ok,true)
  assert.equal(rows.find(r=>r.id.endsWith('-J08')).ok,false)
  assert.equal(summary.group[0].designed,200)
  assert.equal(summary.total.gap,2512)
  const changed=structuredClone(actual)
  changed.candidate.memo=changed.repaired.memo=true
  assert.deepEqual(integrate(changed).summary,summary)
  assert.equal(actual.publicationApproved,false)
  assert.equal(actual.humanAcceptance,'pending')
})
test('同じ名称でも審査用9草案は別の本文に紐付き、再利用回答を別の品質基準に数えない',()=>{
  const items=[...actual.base.trials,...actual.candidate.trials,...actual.repaired.trials]
  assert.equal(items.length,9)
  assert.equal(new Set(items.map(r=>r.inspection.sha256)).size,9)
  assert.ok(items.every(r=>!r.inspection.publicationApproved))
  assert.equal(new Set(items.map(r=>r.extra.id)).size,3)
  assert.equal(summary.added.length,5)
  assert.equal(summary.changes.length,1)
  assert.equal(summary.total.replay['今回再実行'],6)
})
test('既存基準との重複や不明な参照を加算しない。未検証を強制的に合格にしない',()=>{
  for(const mutate of [v=>v.unique=false,v=>v.near.push('OTHER'),v=>v.area='security',v=>v.basis='  ']){
    const notes=data('review/dedup.json')
    mutate(notes[0])
    assert.throws(()=>integrate(actual,notes))
  }
  const missing=structuredClone(actual)
  missing.base.criteria.D01=null
  assert.equal(integrate(missing).summary.total.pending,summary.total.pending+1)
})
test('本文と参照資料の版が明示され、承認を引き継がない',()=>{
  assert.equal(actual.revision.bundles.previous,actual.repair.bundles.previous)
  assert.notEqual(actual.repair.bundles.candidate,actual.revision.bundles.candidate)
  for(const change of [actual.revision,actual.repair]){
    assert.equal(change.review,'pending')
    assert.equal(change.versionReview.needsNewLabel,false)
    assert.equal(change.publicationApproved,false)
  }
})

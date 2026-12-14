import test from 'node:test'
import assert from 'node:assert/strict'
import {read} from '../src/policy.mjs'
import {delivery} from '../tools/delivery.mjs'

test('A06 保全・競合・表示の再実行と24点の実機未測定を別々に再現',()=>{
  const report=delivery()
  assert.deepEqual(report,read(new URL('../evidence/runtime-v15/delivery.json',import.meta.url)))
  assert.equal(report.acceptance,'pending')
  assert.equal(report.field.recorded,0)
  assert.equal(report.preservation.distinctFaults,23)
  assert.equal(report.synchronization.held,10)
  assert.equal(report.recheck.pages,3)
  assert.equal(report.recheck.adopted,false)
  assert.ok(report.recheck.gapPoints.after>report.recheck.gapPoints.before)
  assert.deepEqual([report.render.pages,report.render.slides,report.render.comparisons],[3,3,3])
})

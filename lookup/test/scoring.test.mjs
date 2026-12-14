import test from 'node:test'
import assert from 'node:assert/strict'
import {score} from '../score.mjs'
import {read} from '../bridge.mjs'

const judges=()=>[read('evidence/check-1.json'),read('evidence/check-2.json')]
test('LK-15 重大な対応漏れと切戻し確認不足を元の判定に残す',()=>{
  for(const run of score(judges())){
    assert.deepEqual(run.critical,[8,9])
    assert.deepEqual(run.recall,[14,16])
    assert.deepEqual(run.missing,['mapping','compat'])
    assert.deepEqual(run.disagreements,[])
    assert.equal(run.targetsMet,false)
    assert.equal(run.precision,null)
    assert.equal(run.acceptance,'pending')
  }
})

test('LK-16 審査の欠落、非真偽値、行番号重複・欠落・範囲外では採点を拒否する',()=>{
  for(const mutate of [
    j=>j.pop(),j=>delete j[1].a,j=>delete j[0].b.mapping,
    j=>j[0].c.extra=j[1].a.mapping,j=>j[0].a.compat[0]='true',
    j=>j[1].c.tests[1]=[],j=>j[0].b.mapping[1]=[2,2],
    j=>j[1].b.session[1]=[9999],j=>j[0].c.race[2]=' '
  ]){
    const pair=judges()
    mutate(pair)
    assert.throws(()=>score(pair))
  }
})

test('LK-17 判定の不一致を保留し、試行単位の目標達成と受入を区別する',()=>{
  const pair=judges()
  for(const key of ['mapping','compat'])pair[0].a[key][0]=true
  const [a]=score(pair)
  assert.equal(a.review,'pending')
  assert.deepEqual(a.disagreements,['mapping','compat'])
  assert.deepEqual(a.missing,a.disagreements)
  for(const key of ['mapping','compat'])pair[1].a[key][0]=true
  const [updated,b]=score(pair)
  assert.equal(updated.targetsMet,true)
  assert.equal(updated.acceptance,'pending')
  assert.equal(b.targetsMet,false)
})

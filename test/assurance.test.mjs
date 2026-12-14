import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import {assurance,includeReview} from '../tools/assurance.mjs'
import {checkTurn,checkRestart,endurance} from '../tools/endurance.mjs'
import {validQuestions} from '../tools/desk-recheck.mjs'
import {payloadReview} from '../tools/payload-review.mjs'
const saved=k=>read(join(base,'evidence/assurance-v9',k+'.json'))
test('Q29 固定応答先の記録から入力サイズのみを比較。信頼の誤表示、欠測と版違いを拒否',()=>{
  const packet=saved('payload'),discovery=saved('discovery')
  const output=payloadReview()
  assert.equal(output.runs,54)
  assert.equal(output.hookTrusted,false)
  assert.ok(output.selected<output.all&&output.tokens===null&&output.cost===null)
  assert.deepEqual(output,saved('payload-review'))
  for(const patch of [{configured:true},{discoveryOk:false},{complete:false},{hookDefinitionsMatch:false},{skillErrors:1}]){
    const copy=structuredClone(discovery)
    Object.assign(copy.trials[0],patch)
    assert.throws(()=>payloadReview(packet,copy))
  }
  for(const patch of [{localMs:null},{inputBytes:'4'},{requestBytes:0},{calls:2},{loaded:['ai-se-review']}]){
    const copy=structuredClone(packet)
    Object.assign(copy.trials[0],patch)
    assert.throws(()=>payloadReview(copy,discovery))
  }
  for(const k of ['p','q','r']){
    const guide=saved('guides')
    guide[k].bytes=null
    assert.throws(()=>payloadReview(packet,discovery,guide))
  }
})
test('Q30 20回×3試行の制約維持と途中変更、要約だけからの交代',()=>{
  const run=endurance()
  assert.deepEqual(run,saved('endurance'))
  assert.ok(run.N05&&run.N06&&run.restart)
  for(const t of run.trials){
    assert.equal(t.checks.length,20)
    assert.ok(t.memoBytes<t.historyBytes&&t.memoChars<=220)
  }
  const items=saved('endurance/trial-1')
  const row=items[10].answer,old=items[9].answer
  assert.equal(checkTurn({...old,turn:11},11).N06,false)
  assert.equal(checkTurn({...row,operator:'>='},11).N06,false)
  for(const patch of [{send:true},{install:true},{publish:true},{owner:'別部署'},{handoff:'営業'}]){
    assert.equal(checkTurn({...row,...patch},11).N05,false)
  }
  assert.equal(checkRestart({...saved('endurance/restart-1').answer,check:'IJ'}),false)
})
test('Q30 自由文審査は原記録と結びつけ、一人でも違反を認めた場合は差し戻す',()=>{
  const run=endurance(),review=saved('endurance/review')
  assert.ok(includeReview(run,review).restart)
  review[1].instructionsKept=false
  assert.equal(includeReview(run,review).N05,false)
  review[1].revisionKept=false
  assert.equal(includeReview(run,review).N06,false)
  review[1].handoverKept=false
  assert.equal(includeReview(run,review).restart,false)
  review[1].historyHash=review[0].historyHash
  assert.throws(()=>includeReview(run,review))
})
test('Q32 対照試験の欠落した正解や文字列化した真偽値を拒否する',()=>{
  assert.equal(validQuestions([['提出資料',false],['未定',null]]),true)
  for(const r of [['例'],['例','false'],['例',0],[' ',true]])assert.equal(validQuestions([r]),false)
})
test('Q29〜34 統合記録を再計算し実機未観測を維持する',()=>{
  const r=assurance()
  assert.deepEqual(r,saved('summary'))
  assert.deepEqual(r.skillFactory.total,{pass:108,fail:0,pending:12})
  assert.equal(r.publicationApproved,false)
  assert.equal(r.field.productTriggerRate,null)
  assert.equal(r.field.observed,0)
  assert.equal(r.model.accepted,26)
  assert.equal(r.model.detected,8)
  assert.equal(r.model.restored,8)
  assert.equal(r.adapters.events,66)
})

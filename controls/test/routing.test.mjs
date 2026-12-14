import assert from 'node:assert/strict'
import test from 'node:test'
import {routingCases} from '../../refreshed/src/routing-cases.mjs'
import {routing,summarize} from '../routing.mjs'

const report=routing()
const rows=routingCases().filter(c=>c.skill==='ai-se-sprint')
const answers=()=>new Map(rows.map(c=>[c.id,c.expected===null?'clarify':c.expected?'selected':'other']))

test('固定版15本と3千問を6環境に各3回割り当てても実測には加算しない',()=>{
  assert.deepEqual(JSON.parse(JSON.stringify(routing())),report)
  assert.equal(report.release,'0.16.11')
  assert.equal(report.corpus,'fdb3c63d6eb4dd469acff12e665cb40c2afcc33df2de03315edc79cff4243516')
  assert.equal(report.build,'f3831d51be1cec585c6f2c88a87bb38d1bdbb1fd6147430a57e4dff700aa3c10')
  assert.deepEqual(report.environments,['macos-codex-cli','macos-claude-cli','macos-vscode-copilot',
    'windows-codex-cli','windows-claude-cli','windows-vscode-copilot'])
  assert.deepEqual([report.skills,report.cases,report.trials,report.cells,report.perEnvironment,report.planned],
    [15,3000,3,270,9000,54000])
  assert.deepEqual([report.completed,report.pending,report.triggerTarget,report.field,report.publicationApproved],
    [0,54000,null,'未検証',false])
})
test('O07・O08の境界76件と4件を含め、単独の75件または5件は平均が基準内でも未達',()=>{
  const {boundary,missed,falseTrigger,incomplete}=report.synthetic
  assert.deepEqual(boundary,{target:true,averageWouldPass:true})
  for(const r of [missed,falseTrigger])assert.deepEqual(r,{target:false,averageWouldPass:true})
  assert.deepEqual(incomplete,{target:null,averageWouldPass:null})
})
test('曖昧な依頼の確認と複合依頼の発動を分離し、各1件の不一致は対象・対象外に混ぜない',()=>{
  const {ambiguous,compound,target}=report.synthetic.diagnostics
  assert.equal(target,true)
  assert.deepEqual(ambiguous,{total:20,hits:1,matches:19,missing:0,rate:0.05,agreement:0.95})
  assert.deepEqual(compound,{total:20,hits:19,matches:19,missing:0,rate:0.95,agreement:0.95})
})
test('どの分類でも読込不明があれば率と判定を保留し、確認の回答と区別する',()=>{
  for(const kind of ['positive','negative','ambiguous','compound']){
    const values=answers(),id=rows.find(c=>c.kind===kind).id
    values.set(id,null)
    const {counts,pending,threshold}=summarize(rows,values)
    assert.equal(pending,1)
    assert.equal(threshold,null)
    assert.equal(counts[kind].missing,1)
    assert.equal(counts[kind].agreement,null)
    assert.equal(counts[kind].rate,null)
  }
  const pending=summarize(rows,new Map())
  assert.equal(pending.pending,200)
  assert.equal(pending.threshold,null)
})
test('不明なラベル、別の設問、重複ID、設問欠落を拒否する',()=>{
  assert.throws(()=>summarize(rows,answers().set(rows[0].id,'unknown')))
  assert.throws(()=>summarize(rows,answers().set('unknown','other')))
  assert.throws(()=>summarize([rows[1],...rows.slice(1)],answers()))
  assert.throws(()=>summarize(rows.slice(1),answers()))
})
test('別設問が未観測でも、残り全てを正答して届かない未達は保持する',()=>{
  const values=answers(),group=Object.groupBy(rows,c=>c.kind)
  for(let i=0;i<5;i++){
    values.set(group.positive[i].id,'other')
    values.set(group.negative[i].id,'selected')
  }
  for(const kind of Object.keys(group))values.delete(group[kind][7].id)
  const r=summarize(rows,values)
  assert.equal(r.pending,4)
  assert.equal(r.threshold,false)
  assert.deepEqual(r.failed,['O07','O08'])
  assert.deepEqual(report.synthetic.failedDespiteMissing,{target:false,averageWouldPass:null})
})

import fs from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {summarize} from '../ledger.mjs'
import {data,versions} from '../review.mjs'
import {compare,diagnose,examples} from '../priority.mjs'
import {compareCandidate} from '../comparison.mjs'
const {ledger,summary,unique,business,comparison,authoring,gate}=JSON.parse(fs.readFileSync('computed.json'))
const factory=ledger.find(s=>s.name==='ai-se-skill-factory')
function change(mutator){
  const revised=structuredClone(ledger)
  mutator(revised.find(s=>s.name===factory.name))
  assert.throws(()=>summarize(revised),/原票/)
}
test('再集計は全行・重複を除いた各基準とも原票に一致',()=>{
  assert.deepEqual(summarize(ledger),{summary,unique})
  assert.deepEqual(summary.total,{pass:1581,fail:7,pending:12})
  assert.deepEqual(summary.unique,{pass:573,fail:7,pending:7})
  assert.deepEqual(summary.factory.critical,['K01','K02','K03','K04'])
  assert.equal(summary.factory.pass,181)
  assert.equal(summary.humanAcceptance,'pending')
  assert.equal(summary.publicationApproved,false)
})
test('要約と重大判定の両方を合格に変えても拒否',()=>change(s=>{
  s.details.find(r=>r.id==='K01').ok=true
  s.summary.pass++
  s.summary.fail--
  s.summary.critical.shift()
}))
test('設問の重複・根拠種別の変更・業務行の欠落をそれぞれ拒否',()=>{
  change(s=>{const a=s.details.find(r=>r.cases).cases;a[1]=a[0]})
  change(s=>{s.details.find(r=>r.source==='replay').source='run'})
  change(s=>{s.details=s.details.filter(r=>r.id!=='K03')})
})
test('版を伏せた原票を保持し、版の審査で二者が異なるときは保留',()=>{
  const h=factory.details.find(r=>r.id==='H01')
  assert.equal(h.masked.ok,null)
  assert.equal(h.ok,true)
  const v=[data('reviews/H1'),data('reviews/H2')]
  v[1].F.ok=false
  assert.equal(versions(v).F.ok,null)
  assert.throws(()=>versions(v.slice(0,1)))
})
test('説明の不一致を残し、片方が不合格なら合格に上書きしない',()=>{
  const {disagreements,rows}=business.exercise
  assert.deepEqual(disagreements.map(x=>[x.id,x.one.ok,x.two.ok]),[['M05',true,false]])
  assert.deepEqual(rows.find(r=>r.id==='M05').states,[true,true,false])
})
test('優先順位は最初に異なる列で決める。契約による受信の方向と同点を確認',()=>{
  assert.deepEqual(compare('R16','R15'),{a:'R16',b:'R15',key:'day',direction:'asc',values:['01','02'],ahead:true})
  for(const [a,b,key,direction] of [['R04','R16','received','desc'],['R07','R08','id','asc'],
    ['R27','R22','received','asc'],['R22','R30','id','asc'],['R16','R22','contract','asc']]){
    const pair=compare(a,b)
    assert.ok(pair.ahead&&!compare(b,a).ahead)
    assert.equal(pair.key,key)
    assert.equal(pair.direction,direction)
  }
  assert.throws(()=>compare('R16','R16'))
})
test('全条件で候補数が合っても順序と採用行を別々に検出',()=>{
  const bad=examples('lease')[2]
  assert.ok(bad.every(r=>r.sameCount))
  assert.deepEqual(bad.map(r=>r.inversions.map(x=>[x.a,x.b])),[[['R13','R16']],[['R03','R16']],[],[['R13','R16']]])
  assert.deepEqual(bad[2].conflicts,[compare('R16','R15')])
  const {cases}=data('lease/3/answer')
  assert.throws(()=>diagnose(cases.slice(1)))
  cases[0].dispatch[0]=cases[0].dispatch[1]
  assert.throws(()=>diagnose(cases))
})
test('再試験の成績は未統合案のまま保存し現行台帳への差し替えを拒否',()=>{
  assert.deepEqual(compareCandidate(business.exercise),comparison)
  assert.equal(comparison.integrated,false)
  assert.equal(comparison.publicationApproved,false)
  assert.equal(comparison.before.exact,2)
  assert.equal(comparison.after.exact,3)
  assert.equal(comparison.after.diagnostics.flat().length,12)
  assert.ok(comparison.after.diagnostics.flat().every(r=>r.sameCount&&!r.extra.length&&!r.inversions.length))
  change(s=>{s.details.find(r=>r.id==='K03').states=comparison.trial.rows.find(r=>r.id==='K03').states})
})
test('改訂ツールの版検出と未測定の初期票は人間の許可にならない',()=>{
  assert.deepEqual([authoring.flagged,authoring.unused],[22,15])
  assert.ok(authoring.rows.every(r=>r.publicationApproved===false))
  assert.equal(gate.field.state,'未測定')
  assert.equal(gate.office.state,'未測定')
})

import fs from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {summarize} from '../ledger.mjs'
import {data,versions,documents} from '../review.mjs'
import {compare,examples} from '../priority.mjs'
import {traceDesk} from '../desk.mjs'
const {ledger,summary,unique,business,authoring,gate,migration,allocation}=JSON.parse(fs.readFileSync('computed.json'))
const factory=ledger.find(s=>s.name==='ai-se-skill-factory')
function change(mutator){
  const revised=structuredClone(ledger)
  mutator(revised.find(s=>s.name===factory.name))
  assert.throws(()=>summarize(revised),/原票/)
}
test('15本の原票から全件を一度ずつ集計し、重複を除いた全基準を再現',()=>{
  assert.deepEqual(summarize(ledger),{summary,unique})
  assert.deepEqual(summary.total,{pass:1588,fail:0,pending:12})
  assert.deepEqual(summary.unique,{pass:580,fail:0,pending:7})
  assert.equal(unique.length,587)
  const refs=unique.flatMap(g=>g.refs)
  assert.equal(refs.length,1600)
  assert.equal(new Set(refs).size,1600)
  assert.deepEqual(summary.changed,[factory.name])
  assert.equal(factory.summary.pass,188)
  assert.equal(ledger.filter(s=>!s.changed&&s.summary.pass===100).length,14)
  assert.equal(summary.methods.replay.pass,1196)
})
test('前回の重大4件を含む7件だけが不合格から合格に変わる',()=>{
  assert.ok(summary.changes.every(c=>c.previous===false&&c.ok===true))
  assert.deepEqual(summary.changes.map(c=>c.testId.split('/')[1]),['K01','K02','K03','K04','L03','M04','M05'])
  assert.deepEqual(factory.details.filter(r=>r.previous===false&&r.critical).map(r=>r.id),['K01','K02','K03','K04'])
  assert.deepEqual(summary.criticalOutstanding,[])
})
test('未測定を合格に置換し件数を合わせても拒否',()=>change(s=>{
  s.details.find(r=>r.id==='O08').ok=true
  s.summary.pass++
  s.summary.pending--
}))
test('設問重複・観測元の置換・欠落・票の入替え・現行基準の削除を拒否',()=>{
  change(s=>{const a=s.details.find(r=>r.cases).cases;a[1]=a[0]})
  change(s=>{s.details.find(r=>r.source==='replay').source='run'})
  change(s=>{s.details=s.details.filter(r=>r.id!=='K03')})
  change(s=>s.details.find(r=>r.cases).observations.reverse())
  change(s=>{delete s.details.find(r=>r.id==='O07').releaseCriterion})
})
test('版を伏せた原票と別審査を残し、意見の相違は保留、同じ票の複製は拒否',()=>{
  const h=factory.details.find(r=>r.id==='H01')
  assert.equal(h.masked.ok,null)
  assert.equal(h.ok,true)
  const v=[data('reviews/H1'),data('reviews/H2')]
  v[1].F.ok=false
  assert.equal(versions(v).F.ok,null)
  assert.throws(()=>versions([v[0],v[0]]))
  const ballot=data('reviews/F1')
  assert.throws(()=>documents(factory.name,factory.bundle,versions().F,[ballot,ballot]))
})
test('机上の3000問3400票は単独と二者を分けて保持',()=>{
  const groups=ledger.flatMap(s=>s.details.filter(r=>r.cases))
  const votes=groups.flatMap(r=>r.observations)
  assert.equal(votes.length,3000)
  assert.equal(votes.filter(o=>o.responses.length===1).length,2600)
  assert.equal(votes.filter(o=>o.responses.length===2).length,400)
  const old=structuredClone(factory.details.find(r=>r.cases))
  old.observations[0].responses='Y'
  assert.throws(()=>traceDesk(factory.name,old))
})
test('新規業務3本と継続3系列の全条件が成立し未解決の意見差がない',()=>{
  const {exercise,series}=business
  assert.deepEqual(exercise.observations.map(r=>r.classification),[true,true,true])
  assert.deepEqual(exercise.disagreements,[])
  assert.deepEqual(series.observed.map(s=>s.checks.length),[20,20,20])
  assert.equal(exercise.rows.length+series.rows.length,36)
  assert.ok([...exercise.rows,...series.rows].every(r=>r.ok===true))
})
test('旧版の件数一致時の行取り違えと順序逆転を再検出し、今回の全条件と区別',()=>{
  assert.deepEqual(compare('R16','R15'),{a:'R16',b:'R15',key:'day',direction:'asc',values:['01','02'],ahead:true})
  const bad=examples('../reassess/lease')[2]
  assert.ok(bad.every(r=>r.sameCount))
  assert.equal(bad.flatMap(r=>r.inversions).length,3)
  assert.deepEqual(bad[2].conflicts,[compare('R16','R15')])
  assert.equal(business.diagnostics.flat().length,12)
  assert.ok(business.diagnostics.flat().every(r=>r.sameCount&&!r.extra.length&&!r.inversions.length))
})
test('版の重複と新規を区別し、補足試験や未測定票を正式受入に使わない',()=>{
  assert.deepEqual([authoring.rows.length,authoring.flagged,authoring.unused],[38,23,15])
  assert.ok(authoring.rows.every(r=>r.publicationApproved===false))
  assert.equal(migration.counts.P,51)
  assert.equal(allocation.result,'両群満点・同点')
  assert.equal(gate.field.unverified,66)
  assert.equal(gate.office.deliverables.unverified,24)
  assert.equal(summary.humanAcceptance,'pending')
  assert.equal(summary.publicationApproved,false)
  assert.deepEqual(factory.details.filter(r=>r.ok===null).map(r=>r.id).sort(),
    ['N01','N02','N03','N04','O01','O02','O03','O04','O05','O06','O07','O08'])
})

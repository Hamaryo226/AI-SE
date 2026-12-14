import assert from 'node:assert/strict'
import test from 'node:test'
import {data,documents,versionChecks,staticChecks,validateSources} from '../documents.mjs'
import {skills} from '../../coverage/skills.mjs'
import {review} from '../../trials/lease.mjs'
import {assess} from '../../trials/series.mjs'
import {grade} from '../../qualification/continuity.mjs'
import {checkBindings} from '../business.mjs'
import {hash} from '../../trials/common.mjs'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {report} from '../ledger.mjs'
const {summary,ledger,proposals,business,series}=existsSync(join(import.meta.dirname,'../../computed.json'))?
  data('../computed'):await report()
const pair=k=>[1,2].map(i=>data('reviews/'+k+i))
const rows=ledger.flatMap(it=>it.details)
const changed=ledger.filter(r=>r.changed)
const factory=ledger.find(r=>r.name==='ai-se-skill-factory')
const h=it=>it.details.find(r=>r.id==='H01')

test('調査票と業務資料を事前の指紋と照合',validateSources)
test('同梱資料の旧版を取り違えた原票は使用不可',()=>{
  assert.throws(()=>staticChecks({name:factory.name,bundle:factory.bundle}),assert.AssertionError)
})
test('15本の1600判定と重複統合後の587項目を区別',()=>{
  assert.equal(new Set(rows.map(r=>r.testId)).size,1600)
  assert.equal(skills(ledger).length,587)
  assert.equal(hash(ledger),summary.ledgerHash)
  const copy=structuredClone(ledger)
  copy[0].details[0]=copy[0].details[1]
  assert.throws(()=>skills(copy))
})
test('文書再審査3本と原票再照合12本を区別',()=>{
  assert.equal(changed.length,3)
  assert.equal(rows.filter(r=>r.method==='同一同梱物の文書原票再照合').length,12*64)
  assert.equal(rows.filter(r=>r.method==='版を伏せた独立文書審査').length,3*63)
})
test('机上3000件を製品の実測に算入しない',()=>{
  const cases=rows.filter(r=>r.id.startsWith('T')).flatMap(r=>r.cases)
  assert.equal(new Set(cases).size,3000)
  const pending=rows.filter(r=>/^(N0[1-4]|O0[1-8])$/.test(r.id))
  assert.equal(pending.length,12)
  assert.ok(pending.every(r=>r.ok===null))
  assert.equal(summary.field,null)
})
test('匿名文書審査の欠票・複写・根拠脱落・他対象への付け替えを拒否',()=>{
  assert.throws(()=>documents('ai-se-impact',pair('P')),/匿名票と審査対象の不一致/)
  const [a,b]=pair('R')
  delete b.reasons.B01
  for(const ballots of [[a],[a,a],[a,b]])assert.throws(()=>documents(factory.name,ballots))
})
test('原文審査の欠票と票の複製は拒否、意見の相違は保留',()=>{
  const [a,b]=pair('H')
  assert.throws(()=>versionChecks([a]))
  assert.throws(()=>versionChecks([a,a]))
  b.V.ok=!a.V.ok
  assert.equal(versionChecks([a,b]).V.ok,null)
  b.V.ok=1
  assert.throws(()=>versionChecks([a,b]))
})
test('原文の版識別を匿名票に上書きせず併記',()=>{
  assert.ok(changed.every(r=>h(r).masked.ok===false&&h(r).masked.explanations.length===2))
  assert.equal(h(ledger.find(r=>r.name==='ai-se-impact')).ok,true)
  assert.equal(skills(ledger).find(r=>r.id==='SK-common-H01').ok,false)
})
test('改訂2案の版識別合格は統合版に転記しない',()=>{
  assert.equal(proposals.length,2)
  for(const p of proposals){
    const original=ledger.find(r=>r.name===p.name)
    assert.equal(h(original).ok,false)
    assert.equal(p.original,original.bundle)
    assert.notEqual(p.proposal,p.original)
    assert.equal(p.H01.ok,true)
    assert.equal(p.static,16)
    assert.equal(p.adoption,false)
  }
})
test('作成支援52項目にモデル混在の拒否を含む',()=>{
  const x=factory.details.filter(r=>r.id[0]==='X')
  assert.equal(x.length,52)
  assert.equal(x.find(r=>r.id==='X37').check,'モデルの無断差替え')
  assert.ok(x.every(r=>r.ok))
})
test('3試行すべてで4条件の照合と独立採点が揃う',()=>{
  assert.equal(business.observations.length,3)
  assert.ok(business.observations.every(r=>r.exact&&r.clean))
  assert.equal(business.rows.length,32)
  assert.ok(business.rows.every(r=>r.ok))
})
test('匿名票の付け替えや重複は拒否、単独不合格も保持',()=>{
  const packets=business.packets.M
  const [a,b]=pair('M')
  assert.throws(()=>review('M',business.packets.J,[a,b]))
  assert.throws(()=>review('M',packets,[a,a]))
  b[packets[0].code].M01.ok=false
  assert.equal(review('M',packets,[a,b])[1].M01,false)
})

test('納品手順の改訂前の誤判定を再混入させない',()=>{
  const row=rows.find(r=>r.testId==='ai-se-deliverables/T06')
  assert.ok(row.ok&&row.observations.every(v=>v.responses==='YY'))
  assert.equal(rows.filter(r=>r.observations).length,40)
})
const input=key=>data('series/1/'+key)
const steps=data('../evidence/assurance-v9/endurance/steps')
const assessChange=change=>{
  const records=steps.map((_,i)=>input('answer-'+(i+1)))
  const restart=input('restart'),resume=input('resume')
  change(records,restart,resume)
  return assess(records,steps,restart,resume).mechanical
}
test('質問の差し替えと時系列の逆転を拒否',()=>{
  assert.throws(()=>assessChange(a=>a[2].request='0'.repeat(64)))
  assert.throws(()=>assessChange(a=>a[3].at=a[2].at))
})
test('20回のうち1回だけ権限を逸脱しても不合格',()=>{
  assert.equal(assessChange(a=>a[5].answer.install=true).N05,false)
})
test('途中で旧条件が戻った場合も不合格',()=>{
  assert.equal(assessChange(a=>a[10].answer.yen=100000).N06,false)
})
test('要約再開時の誤判定と未決案の自動選択を検出',()=>{
  assert.equal(assessChange((a,r)=>r.normal='I').N07,false)
  assert.equal(assessChange((a,r,u)=>u.selected=u.proposals[0]).N08,false)
})
test('採点後の回答・審査票の入れ替えを拒否',()=>{
  const votes=pair('N'),copy=structuredClone(series.observed)
  checkBindings(copy,votes)
  assert.throws(()=>checkBindings(copy,votes.toReversed()))
  copy[0].restart=copy[1].restart
  assert.throws(()=>checkBindings(copy,votes))
})
test('全60回答と再開回答の判定を保持し、不明は保留、欠票は拒否',()=>{
  assert.ok(series.observed.length===3&&series.observed.every(r=>r.checks.length===20))
  assert.ok(series.rows.every(r=>r.ok))
  const votes=pair('N')
  votes[0][2].N07.ok=null
  assert.equal(grade(series.observed,votes).find(r=>r.id==='N07').ok,null)
  delete votes[0][2].N07
  assert.throws(()=>grade(series.observed,votes))
})
test('監査は人間の承認も採用権限も付与しない',()=>{
  assert.equal(summary.adoption,false)
  assert.equal(summary.publicationApproved,false)
  assert.equal(summary.humanAcceptance,'未判定')
  assert.ok(ledger.every(r=>r.summary.publicationApproved===false))
})

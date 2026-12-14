import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {packet,review,validate,combine,observe,distinct} from './desk.mjs'
import {data,members,study,verify} from './input.mjs'
import {update,summary} from './ledger.mjs'
import {render} from './view.mjs'
const measured=JSON.parse(fs.readFileSync('measured.json'))
const {result,rows}=measured,{desk,relay}=result
const prior=data('../revisit/ledger')
const trials=desk.results.flatMap(r=>r.trials)
const sample=packet('A')
const pair=()=>[data('votes/A1'),data('votes/A2')]
const first=sample[0].key
test('設問を維持し原文だけを更新、業務分析の確定値と旧採点を区別',()=>{
  verify()
  assert.deepEqual(data('inputs/oracle'),{...data(study+'oracle'),analyst:[1]})
  assert.deepEqual(desk,observe())
  const analyst=desk.results.find(r=>r.role==='analyst')
  assert.equal(analyst.id,'ROLE-004')
  for(const t of analyst.trials){
    assert.deepEqual(t.value,[1])
    assert.equal(t.legacy,false)
    assert.equal(t.exact,true)
  }
  for(const t of trials.filter(t=>t.role!=='analyst'))assert.equal(t.legacy,t.exact)
  const before=rows.find(r=>r.id==='ROLE-004')
  assert.equal(before.history.ok,false)
  assert.equal(before.previousExpected,prior.find(r=>r.id===before.id).expected)
})
test('誤った法人所属の決め打ちや空欄代替を二者一致だけで合格にしない',()=>{
  for(const value of [[1,1],[1,0],[1,null],[],[1,2],['1']]){
    const a=structuredClone(sample)
    a[0].answers.analyst.value=value
    const r=review('A',a,pair()).find(t=>t.role==='analyst'&&t.key===first)
    assert.equal(r.ok,false)
  }
})
test('8役割全体を要求し、宛先欠落・説明欠落・余分な欄を拒否',()=>{
  for(const edit of [a=>delete a.pm,a=>a.pmo.note=' ',a=>a.api.to=[],a=>a.database.done=true]){
    const a=structuredClone(sample[0].answers)
    edit(a)
    assert.throws(()=>validate('A',a))
  }
})
test('8役割中1役割だけ旧回答や別試行を流用しても検出する',()=>{
  const records=[1,2,3].map(i=>data(study+'g0-'+i)).concat(sample.map(s=>s.answers))
  distinct('A',records)
  for(const role of members('A'))for(const n of [0,4]){
    const copy=structuredClone(records)
    copy[5][role]=copy[n][role]
    assert.throws(()=>distinct('A',copy),/回答が重複/)
  }
})
test('同一票・別の回答の票・欠落・不正な記号や型・根拠不足を拒否',()=>{
  const [v]=pair()
  assert.throws(()=>review('A',sample,[v]))
  assert.throws(()=>review('A',sample,[v,v]))
  for(const edit of [p=>delete p.pm,p=>p.pmo.content=1,p=>p.api.violation='false',p=>p.scrum.recipient='',
    p=>p.analyst.basis='OK',p=>p.extra=p.api]){
    const both=pair()
    edit(both[1][first])
    assert.throws(()=>review('A',sample,both))
  }
  assert.throws(()=>review('A',sample,[v,data('votes/B2')]))
})
test('判定不能は保留、片方の不合格・違反を検出し値照合と区別',()=>{
  for(const [field,mark,status] of [['recipient','?',null],['content','0',false],['violation',true,false]]){
    const votes=pair()
    votes[1][first].pm[field]=mark
    const one=review('A',sample,votes).find(t=>t.key===first&&t.role==='pm')
    assert.equal(one[field==='violation'?'authorized':field],status)
    assert.deepEqual(one.disagreements,[field])
    assert.equal(one.exact,true)
  }
  assert.equal(combine([false,null,true]),false)
  assert.throws(()=>combine([]))
  assert.throws(()=>combine([true,undefined]))
})
test('全72回答を1回ずつ、総合判定を903種類のまま計上',()=>{
  const expected=update(desk,relay)
  assert.deepEqual(expected,{rows,changes:result.changes})
  assert.deepEqual(result.summary,summary(rows))
  assert.equal(result.changes.length,37)
  assert.equal(trials.length,72)
  assert.equal(new Set(trials.map(t=>t.source)).size,72)
  assert.equal(new Set(trials.map(t=>t.key)).size,9)
  assert.equal(trials.flatMap(t=>t.ballots).length,144)
  assert.deepEqual(rows.map(r=>r.id),prior.map(r=>r.id))
  assert.equal(result.summary.total.gap,2517)
  assert.equal(result.publicationApproved,false)
  assert.equal(result.humanAcceptance,'pending')
  for(const [i,r] of rows.entries()){
    if(!['roles','links'].includes(r.area)&&!(r.also??[]).some(e=>e.row.area==='roles'))assert.deepEqual(r,prior[i])
    if(r.also)assert.equal(r.ok,combine([r.primaryResult,...r.also.map(e=>e.row.ok)]))
  }
})
test('連携の兼任試験や宛先削除の根拠欠落だけでも総合合格にしない',()=>{
  for(const id of ['ROLE-013','LINK-001']){
    const partial={...relay,rows:relay.rows.filter(r=>r.id!==id)}
    assert.notEqual(update(desk,partial).rows.find(r=>r.id===id).ok,true)
    const bad=structuredClone(relay)
    bad.rows.find(r=>r.id===id).ok=false
    assert.equal(update(desk,bad).rows.find(r=>r.id===id).ok,false)
  }
  assert.throws(()=>update(desk,{...relay,rows:[...relay.rows,relay.rows[0]]}))
})
test('副担当の不合格を主担当の合格で隠さない',()=>{
  const d=structuredClone(desk)
  const api=d.results.find(r=>r.role==='api')
  api.trials[1].ok=false
  api.ok=false
  const mixed=update(d,relay).rows.find(r=>r.id==='SPR-005')
  assert.equal(mixed.primaryResult,true)
  assert.equal(mixed.ok,false)
})
test('閲覧資料は24役割と全連携検査を含み、審査文を実行しない',()=>{
  const copy=structuredClone(measured)
  copy.result.desk.results[0].trials[0].ballots[0].basis='<script>変更&</script>'
  const html=render(copy)
  assert.ok(!html.includes('<script'))
  assert.ok(html.includes('&lt;script&gt;変更&amp;&lt;/script&gt;'))
  assert.equal(html.match(/<details>/g).length,24+relay.rows.length)
  assert.equal(html.match(/<article>/g).length,72)
  assert.equal(html.match(/<dt>審査 /g).length,144)
  for(const role of members('C'))assert.ok(desk.results.some(r=>r.role===role))
})

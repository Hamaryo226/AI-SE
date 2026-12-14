import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {base} from '../../src/distribution.mjs'
import {read} from '../../src/policy.mjs'
import {validate,consolidate,count,targets} from '../register.mjs'
import {table,study} from '../report.mjs'
import {analyst,answers} from '../analyst.mjs'
import {combine} from '../skills.mjs'
import {exercise} from '../delivery.mjs'

const stored=key=>read(join(base,'coverage/evidence',key+'.json'))
const ledger=stored('ledger')
const pair=ledger.filter(r=>r.also).flatMap(({also,primaryResult,...row})=>[{...row,ok:primaryResult},...also.map(e=>e.row)])
test('設計目標の変化・空の区分・未観測の誤加算を拒否',()=>{
  const original=readFileSync(join(base,'ROADMAP.md'),'utf8')
  assert.throws(()=>targets(original.replace('14本 × 100 | 1,400','14本 × 100 | 1,500')))
  assert.throws(()=>count(ledger.filter(r=>r.area!=='links')),/空の区分/)
  assert.deepEqual(count(ledger).total,{goal:3420,designed:903,pass:891,fail:4,pending:8,excluded:0,gap:2517})
  assert.throws(()=>validate([{...ledger[0],ok:undefined}]),/判定の欠落/)
})
test('正規化した欠陥の重複、資料の欠落・参照番号の誤りを検出',()=>{
  const r=ledger[0]
  assert.throws(()=>validate([r,r]),/ID重複/)
  assert.throws(()=>validate([r,{...r,id:'new-id',check:r.check+'　'}]),/同一の欠陥/)
  assert.throws(()=>validate([{...r,refs:[]}]),/参照不正/)
  assert.throws(()=>validate([{...r,refs:['coverage/evidence/skill-rows.json#/unknown']}]),/参照先の項目/)
  assert.throws(()=>validate([{...r,refs:['coverage/../README.md']}]),/参照先不正/)
})
test('副担当を1回だけ数え、統合時も失敗と未検証を保持',()=>{
  assert.equal(consolidate(pair).length,5)
  const sample=structuredClone(pair)
  sample[1].ok=null
  assert.equal(consolidate(sample)[0].ok,null)
  sample[1].ok=false
  assert.equal(consolidate(sample)[0].ok,false)
  assert.throws(()=>consolidate(sample.slice(1)),/統合条件/)
  const [a,b]=sample.map(r=>r.id)
  assert.throws(()=>consolidate(sample,[[a,b,'根拠'],[b,a,'循環']]),/統合条件/)
  assert.throws(()=>consolidate(sample,[[a,b,'根拠'],[a,b,'重複']]),/副担当の重複/)
})
test('共通72基準と6環境を一度だけ数え、1,600行の出所を保持',()=>{
  const skills=ledger.filter(r=>['factory','skills'].includes(r.area))
  assert.equal(skills.length,587)
  const group=skills.filter(r=>r.id.startsWith('SK-common-'))
  assert.equal(group.length,72)
  assert.ok(group.every(r=>r.refs.length===15))
  const suite=skills.find(r=>r.id==='SK-product-suite')
  assert.equal(suite.refs.length,6)
  assert.equal(suite.ok,null)
  assert.equal(new Set(skills.flatMap(r=>r.refs)).size,1600)
  assert.equal(combine([true,null]),null)
  assert.equal(combine([null,false]),false)
  assert.throws(()=>combine([]))
})
test('退行対策の追試は当初の業務分析の不足を消さない',()=>{
  const comparison=analyst()
  assert.equal(comparison.old,9)
  assert.equal(comparison.proposal,9)
  assert.equal(comparison.adopted,false)
  assert.equal(ledger.find(r=>r.id==='ROLE-004').ok,false)
  const data=k=>read(join(base,'coverage/analyst',k+'.json'))
  const answer=data(comparison.records[0].code)
  answer.A.gap=[1]
  assert.deepEqual(answers(answer,data('frozen').key),[false,true,true])
})
test('原本の印刷余白だけを変えると計画が同じでも停止',()=>{
  const r=exercise('margins')
  assert.equal(r.oldRecorded,2)
  assert.equal(r.pair.original,false)
  assert.equal(r.pair.plan,true)
  assert.equal(r.status,'不合格')
})
test('改訂値だけを変えた場合を検出、JSONキー順の相違では止めない',()=>{
  const r=exercise('revision')
  assert.equal(r.oldRecorded,2)
  assert.equal(r.pair.original,true)
  assert.equal(r.pair.plan,false)
  assert.equal(r.status,'不合格')
  assert.equal(exercise('order').pair.plan,true)
})
test('両OSの片方だけなら未検証で保持',()=>{
  const r=exercise('missing')
  assert.equal(r.pair.original,null)
  assert.equal(r.pair.plan,null)
  assert.equal(r.status,'保留')
})
test('一覧CSVは出典を残し式開始文字を拒否',()=>{
  const csv=table(ledger)
  assert.equal(csv[0],'\uFEFF')
  assert.equal(csv.split('\r\n').length,ledger.length+2)
  assert.match(csv,/REC-011/)
  assert.throws(()=>table([{...ledger[0],expected:' =1+1'}]),/表計算式/)
})
test('全区分を再実行し保持された台帳と照合',async()=>{
  const current=await study()
  assert.deepEqual(current.ledger,ledger)
  assert.deepEqual(current.result,stored('results'))
  assert.equal(current.result.publicationApproved,false)
  assert.equal(current.result.humanAcceptance,'未判定')
})

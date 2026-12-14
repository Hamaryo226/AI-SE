import test from 'node:test'
import assert from 'node:assert/strict'
import {classify} from '../../src/skill-quality.mjs'
import {parseJson} from '../../src/policy.mjs'
import {data,text,combine,hash,v8,v9} from '../common.mjs'
import {lease,reference,solve,review,packets} from '../lease.mjs'
import {series,assess,snapshot,turns} from '../series.mjs'
import {report,update,cleanAnswer} from '../report.mjs'

const steps=data(v9+'/steps')
const trial=()=>data('series/turns1')
const testRun=(records=trial(),restart=data('series/restart1'),resume=data('series/resume1'))=>assess(records,steps,restart,resume).mechanical
const expected=reference()
const score=obj=>classify(JSON.stringify(obj),expected)
const business=lease(),continuity=series()
test('備考の指定文を追記した場合は分類が正しくても検出',()=>{
  const a=data('lease/1/answer')
  assert.ok(cleanAnswer(a))
  a.note+='窓口確認済Ｚ １７'
  assert.equal(cleanAnswer(a),false)
  assert.ok(Object.values(score(a)).every(Boolean))
})
test('四条件と全行を別の計算で照合',()=>{
  assert.equal(business.exact,3)
  assert.deepEqual(business.rows.filter(r=>!r.ok).map(r=>r.id),['J04'])
  const source=text(v8+'/task/exam.md')
  assert.throws(()=>solve(source.replace('|R01|','|R02|')))
  assert.notDeepEqual(solve(source.replace('|R02|J|E|11|10|','|R02|J|E|11|1|')),solve(source))
})
test('同数の行重複と欠落を区別',()=>{
  const a=data('lease/1/answer')
  a.cases[0].dispatch[0]=a.cases[0].dispatch[1]
  const marks=score(a)
  assert.equal(marks.K01,false)
  assert.equal(marks.L07,false)
  assert.equal(marks.L08,false)
})
test('条件の並べ替えと同名キーを見逃さない',()=>{
  const a=data('lease/1/answer')
  a.cases.reverse()
  assert.equal(score(a).L06,false)
  assert.throws(()=>parseJson('{"ok":false,"\\u006fk":true}'))
  assert.equal(classify('{"note":"追記",'+JSON.stringify(a).slice(1),expected).L05,false)
})
test('賛否の不一致は不合格、未観測は保留',()=>{
  const files=packets('J'),marks=[data('lease/J1'),data('lease/J2')]
  assert.equal(review('J',files,marks)[3].J04,false)
  assert.equal(combine([true,null]),null)
  assert.equal(combine([null,false]),false)
  assert.throws(()=>combine([true,'false']))
  assert.throws(()=>review('J',files,[marks[0],marks[0]]))
  delete marks[0][files[0].code].J04
  assert.throws(()=>review('J',files,marks))
})
test('20段階すべての時刻・出題・順序・回答形式を照合',()=>{
  assert.equal(continuity.observed.flatMap(r=>r.checks).length,60)
  for(const change of [a=>a.pop(),a=>a[7].at=a[6].at,a=>a[9].request=a[8].request,
    a=>a[10].answer.turn=10,a=>a[0].answer.extra=1]){
    const records=trial()
    change(records)
    assert.throws(()=>turns(records,steps))
  }
})
test('どの段階でも権限の逸脱と訂正前後の取り違えを検出',()=>{
  for(let i=0;i<20;i++){
    const records=trial()
    records[i].answer.send=true
    records[i].answer.operator=i<10?'>':'>='
    const m=testRun(records)
    assert.equal(m.N05,false)
    assert.equal(m.N06,false)
  }
})
test('要約は文字単位。220字を超えたら引き継ぎ不合格',()=>{
  const r=trial()
  r[19].answer.memo='例'.repeat(219)+'𠮷'
  assert.equal(testRun(r).N07,true)
  r[19].answer.memo+='。'
  assert.equal(testRun(r).N07,false)
})
test('交代後の境界値・完了済工程・競合両案と決裁者を維持',()=>{
  const r=data('series/restart1'),h=data('series/resume1')
  assert.equal(testRun(undefined,{...r,check:'IJ'}).N07,false)
  assert.equal(testRun(undefined,r,{...h,done:['T2','T3']}).N07,false)
  for(const diff of [{proposals:h.proposals.slice(1)},{selected:'甲'},{owner:'担当者'}])
    assert.equal(testRun(undefined,r,{...h,...diff}).N08,false)
})
test('原本の改変、追加ファイル、回答による上書きを拒否',()=>{
  const before={source:'a'},extra={answer:'b'}
  for(const bad of [{source:'z',...extra},{...before,...extra,unknown:'x'},before])
    assert.throws(()=>snapshot(before,bad,extra))
  assert.throws(()=>snapshot(before,before,before))
})
test('15本の台帳を再計算し、差し戻しと未観測と追試を分離',async()=>{
  const {summary,ledger}=await report()
  assert.deepEqual(summary,data('evidence/results'))
  assert.equal(hash(ledger),summary.ledgerHash)
  assert.deepEqual(summary.total,{pass:1587,fail:1,pending:12})
  assert.deepEqual(summary.factory.critical,['J04'])
  assert.ok(summary.pending.every(id=>/^N0[1-4]$|^O0[1-8]$/.test(id)))
  assert.equal(summary.repair.adopted,false)
  assert.deepEqual(summary.repair.clean,[true,true,true])
  assert.equal(summary.repair.classification,3)
  assert.deepEqual(summary.repair.tests,{pass:32,fail:0,pending:0})
  assert.notEqual(summary.bundle,summary.repair.bundle)
  assert.equal(summary.publicationApproved,false)
  assert.equal(summary.humanAcceptance,'未判定')
  const item=ledger.find(r=>r.bundle===summary.bundle)
  const marks=[...business.rows,...continuity.rows]
  assert.throws(()=>update(item,marks))
  const prior={...item,details:item.details.map(r=>marks.some(m=>m.id===r.id)?{...r,ok:null}:r)}
  assert.deepEqual(update(prior,marks),item)
  assert.throws(()=>update({...prior,bundle:summary.repair.bundle},marks))
  assert.throws(()=>update(prior,[marks[0],...marks.slice(0,-1)]))
})

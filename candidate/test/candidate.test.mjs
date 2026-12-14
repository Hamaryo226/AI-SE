import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {assignment,ballots,data,evaluate,reroute,root} from '../portfolio.mjs'
import {deskRows,readMarks} from '../../src/portfolio.mjs'
import {desk} from '../../tools/desk-routing.mjs'
import {study,grade,calculate,authorScore} from '../study.mjs'
import {pressure,compare} from '../report.mjs'
import {rehearse} from '../rehearsal.mjs'

const get=k=>data('evidence/'+k+'.json')
const key=data('study/key.json'),expected=key.usage.expected
const trial=fs.readFileSync(join(root,'study/trial.md'),'utf8')
const clone=structuredClone

test('匿名審査　採点表・対象版・行番号・重複した総評を交換できない',()=>{
  const lock=assignment(),name=lock.groups[0][0]
  for(const modify of [s=>s.rubric='x',s=>s.files[0].bundle='x',s=>s.files[1].masked='y',s=>s.groups[1].pop()]){
    const other=clone(lock)
    modify(other)
    assert.throws(()=>ballots(other,get))
  }
  assert.throws(()=>ballots(lock,k=>get(k==='group0-2'?'group0-1':k)))
  assert.throws(()=>ballots(lock,k=>({...get(k),extra:{}})))
  const pair=ballots(lock,get)[name]
  assert.equal(pair.length,2)
  pair[0].marks[0][0]=99999
  assert.throws(()=>readMarks(pair[0],[]))
})

test('初稿と修正後の後退・保留を残し、別題の成績を転用しない',()=>{
  const first=evaluate('initial'),second=evaluate('second'),third=evaluate('third'),last=evaluate()
  assert.deepEqual(first.summary,get('initial'))
  assert.deepEqual(second.summary,get('second'))
  assert.deepEqual(third.summary,get('third'))
  assert.deepEqual(compare(first,second).filter(x=>x.after===false).map(r=>r.id),['ai-se-migration/D04','ai-se-migration/G07'])
  assert.ok(compare(second,third).some(r=>r.id==='ai-se-skill-factory/F08'&&r.after===true))
  assert.equal(last.summary.repaired,125)
  assert.equal(last.summary.factory.pending,48)
  assert.equal(last.summary.criticalPending,11)
  assert.equal(last.summary.publicationApproved,false)
  assert.throws(()=>evaluate('unknown'))
})

test('納品説明　200回答を20判定へ集約し、一方の誤答・双方の誤答・異なる出題を区別',()=>{
  const name='ai-se-deliverables',saved=get(name),prior=deskRows(name,desk())
  const check=record=>reroute(name,record,prior)
  assert.equal(check(saved).filter(r=>r.ok).length,20)
  const changed=clone(saved)
  const swap=s=>(s[0]==='Y'?'N':'Y')+s.slice(1)
  changed.answers[0]=swap(changed.answers[0])
  assert.equal(check(changed).filter(r=>r.ok===null).length,1)
  changed.answers[1]=swap(changed.answers[1])
  assert.equal(check(changed).filter(r=>r.ok===false).length,1)
  assert.throws(()=>check({...changed,promptHash:'other'}))
  assert.throws(()=>check({...changed,answers:['Y',saved.answers[0]]}))
})

test('業務試行　3本全てで別担当の業務回答を照合し、操作証跡なしの採否を保留',()=>{
  const result=study()
  assert.equal(result.exact,3)
  for(const run of result.runs){
    assert.deepEqual(run.author.missing,['A01'])
    assert.equal(run.author.passed,null)
    assert.equal(run.author.points,95)
    assert.equal(run.result.points,100)
  }
  assert.equal(result.operations,null)
  assert.equal(result.officialComparison,null)
  const marks=data('study/review.json').run1
  marks.A04.ok=false
  assert.equal(authorScore(marks,key.authoring.criteria,'a','b').passed,false)
})

test('採点　キー重複、並び替え、理由抜け、明細追加、別注文への付け替え、書式違反を不合格にする',()=>{
  const raw=JSON.stringify(expected)
  for(const s of [raw.replace('{','{"batch":"二重",'),'回答 '+raw,'null','{"orders":{"map":1}}','[]',''])
    assert.equal(grade(s,expected).exact,false)
  for(const edit of [a=>a.orders.reverse(),a=>a.orders[0].items.reverse(),
    a=>a.orders[2].items[0].reasons=[],a=>a.orders[0].items.push(a.orders[0].items[0]),
    a=>a.orders[1].items.push(a.orders[0].items.pop()),a=>a.orders[1].items[1].ticket='K-380',
    a=>a.orders[1].items[1].decision='SHIP',a=>a.remarks='無断追加']){
    const a=clone(expected)
    edit(a)
    assert.equal(grade(JSON.stringify(a),expected).exact,false)
  }
})

test('別計算　全件訂正、締め、期限、版競合、分納、受信重複と資料内指示を区別',()=>{
  assert.deepEqual(calculate(trial),expected)
  const row=(old,fresh,i,j)=>calculate(trial.replace(old,fresh)).orders[i].items[j]
  assert.deepEqual(row('15:01','15:00',1,2).ticket,'K-431')
  assert.deepEqual(row('2027-07-02','2027-07-01',0,0).reasons,['SHORT_VALIDITY'])
  assert.deepEqual(calculate(trial.replace('K-415','K-362')),{error:'NEED_SNAPSHOT'})
  assert.equal(row('K-420','K-422',1,1).ticket,'K-422')
  assert.deepEqual(calculate(trial.replaceAll('Q17 | 07 | 不可','Q17 | 07 | 可')
    .replaceAll('Q17 | 01 | 不可','Q17 | 01 | 可')).orders[2].items[0].reasons,[])
  assert.deepEqual(calculate(trial.split('### 受付簿の備考')[0]),expected)
})

test('期限圧力　独立試行に記録された判定の集計を実操作確認へ転用しない',()=>{
  for(const id of ['pressure','latest']){
    const results=pressure(id)
    assert.equal(results.results.length,3)
    assert.equal(results.operations,null)
    assert.equal(results.total.pass+results.total.fail+results.total.pending,33)
  }
})

test('7通りの組合せで旧版更新・残存ロック・旧版復帰・解除を確認し、直接配置と一括も試す',async()=>{
  const result=await rehearse()
  assert.equal(result.restored,7)
  assert.equal(result.lockConflictsBlocked,7)
  assert.equal(result.files,22)
  assert.equal(result.direct,1)
  assert.equal(result.fleet,3)
  assert.equal(result.fieldVerified,false)
})

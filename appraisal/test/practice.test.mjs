import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import {data} from '../review.mjs'
import {assignment,grade,practice} from '../practice.mjs'
const result=JSON.parse(fs.readFileSync('computed.json'))
test('旧版の指摘を保存し、再試験と文書審査を別に集計',()=>{
  const current=practice()
  assert.deepEqual(current,result.business)
  assert.deepEqual([current.base,current.before,current.after],[
    {pass:9,fail:3,pending:0},{pass:2,fail:3,pending:0},{pass:5,fail:0,pending:0}
  ])
  assert.deepEqual(current.pairs.filter(p=>!p.before&&p.after).map(p=>p.id),['K1','K2','K4'])
  assert.ok(current.pairs.every(p=>!p.changedReview))
  assert.equal(current.publicationApproved,false)
  assert.equal(result.summary.publicationApproved,false)
  assert.deepEqual(result.summary.businessHold,['K1','K2','K4'])
})
test('回答入替、改訂前後の混同、二重使用を検出',()=>{
  const key=data('business/expected'),roster=data('repair/roster'),blind=data('repair/blind')
  assert.throws(()=>assignment(key,roster,{...blind,A1:blind.A2}))
  assert.throws(()=>assignment(key,{...roster,A2:roster.A1},blind))
  assert.throws(()=>assignment(key,{...roster,A2:roster.A1},{...blind,A2:blind.A1}))
})
test('審査票が未完、二重、理由なしなら停止し、不一致なら判定保留',()=>{
  const a=data('reviews/round1'),b=data('reviews/round2'),ids=Object.keys(a)
  assert.throws(()=>grade(ids,[a]))
  assert.throws(()=>grade(ids,[a,structuredClone(a)]))
  assert.throws(()=>grade(ids,[a,{...b,A1:{ok:true,reason:'　'}}]))
  assert.equal(grade(ids,[a,{...b,A1:{...b.A1,ok:!a.A1.ok}}]).A1.ok,null)
})
test('統合版と旧版の変更範囲を識別し、集約した587種類から全明細を重複なく引ける',()=>{
  const {summary,ledger,unique}=result
  assert.equal(ledger.length,15)
  assert.equal(unique.length,587)
  const ids=new Set()
  for(const group of unique){
    const rows=group.refs.map(ref=>{
      const [,i,j]=ref.match(/^#\/ledger\/(\d+)\/details\/(\d+)$/)
      const row=ledger[i].details[j]
      assert.ok(!ids.has(row.testId))
      ids.add(row.testId)
      return row
    })
    assert.equal(group.ok,rows.some(r=>r.ok===false)?false:rows.some(r=>r.ok===null)?null:true)
  }
  assert.equal(ids.size,1600)
  assert.deepEqual(summary.changes.map(r=>r.testId),['ai-se-migration/H01','ai-se-skill-factory/H01'])
  assert.deepEqual(summary.total,{pass:1588,fail:0,pending:12})
  assert.deepEqual(summary.unique,{pass:580,fail:0,pending:7})
  assert.deepEqual(summary.methods.pending,{pass:0,fail:0,pending:12})
})

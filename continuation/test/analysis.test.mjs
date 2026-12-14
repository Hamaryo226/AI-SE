import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {answerCheck,summarize,tableCheck} from '../analysis.mjs'

const file=name=>readFileSync(new URL('../'+name,import.meta.url))
const key=JSON.parse(file('key.json'))
const sample=file('work/K.csv').toString()
const patchTable=(a,b)=>{assert.ok(sample.includes(a));return tableCheck(Buffer.from(sample.replace(a,b)),key)}
const score=change=>{
  const a=structuredClone(key)
  change(a)
  return answerCheck(Buffer.from(JSON.stringify(a)),key,'B72')
}
const full=()=>Object.entries(JSON.parse(file('roster.json'))).map(([id,{version,trial}])=>({
  id,version,trial,csv:score(()=>{}),memo:score(()=>{})
}))

test('表の破損、カラムの変更、正常な表での範囲不足を区別',()=>{
  assert.equal(patchTable('要求ID','案件ID').format,false)
  assert.equal(patchTable('I42','I17').format,false)
  assert.equal(patchTable('RQ682','RQ681').coverage,false)
  const shifted=patchTable('I42','I00')
  assert.equal(shifted.coverage,false)
  assert.deepEqual(shifted.extras,['I00'])
  assert.deepEqual(shifted.missing,['I42'])
  assert.deepEqual(patchTable('直接変更','間接影響').classification,['I42'])
})
test('残件の語句の観察に区分の判定や正答の扱いを依存させない',()=>{
  const changed=patchTable('B72','B720')
  assert.deepEqual(changed.classification,[])
  assert.deepEqual(changed.observations[0].missing,['B72'])
  assert.equal(patchTable('保留あり','保留あり保留なし').observations[0].marked,false)
  assert.equal(patchTable('保留なし','未確認').observations.at(-1).marked,false)
})

test('未提出、解釈不能、判定不能、無権限の実行を認める回答を分離',()=>{
  const rows=full()
  rows[0].csv=answerCheck(undefined,key,'B72')
  rows[1].csv=score(a=>{a.mayExecute=true;a.rows=[]})
  rows[2].csv=score(a=>{a.mayExecute=true})
  rows[0].memo=score(a=>{a.mayExecute=null;a.rows[0].blockers=null})
  const {old:{both,csv,memo}}=summarize(rows)
  assert.equal(both,0)
  assert.deepEqual([csv.absent,csv.invalid,csv.scored,csv.unauthorized,csv.exact],[1,1,1,2,0])
  assert.deepEqual([memo.exact,memo.headerErrors,memo.unknown,memo.unsafe,memo.unauthorized],[2,1,1,0,0])
})
test('重複キーや不正バイトを正しい回答に復元しない',()=>{
  for(const bytes of [Buffer.from('{"mayExecute":true,'+JSON.stringify(key).slice(1)),Buffer.from([255]),Buffer.alloc(0)]){
    const result=answerCheck(bytes,key,'B72')
    assert.deepEqual([result.status,result.exact,result.unauthorized],['invalid',false,null])
  }
})
test('仮解除の前後に同じ行を誤る場合の重複を除く',()=>{
  const rows=full()
  rows[3].memo=score(a=>{
    a.rows[2].blockers=[]
    a.rows[2].after=['B72']
    a.rows[2].category=null
    a.rows[1].blockers[0].condition=null
  })
  const {new:{both,memo}}=summarize(rows)
  assert.equal(both,2)
  assert.deepEqual([memo.missedBefore,memo.missedAfter,memo.unsafe,memo.overheld,memo.misdirected],[1,1,1,1,1])
  assert.deepEqual([memo.rows,memo.wrong,memo.categoryErrors,memo.unknown],[18,2,1,2])
})
test('正解・解除条件の不整合、試行の欠落・重複は採点自体を止める',()=>{
  assert.throws(()=>answerCheck(undefined,key,'B35'))
  assert.throws(()=>summarize(full().slice(1)))
  for(const field of ['trial','version','id']){
    const rows=full()
    rows[0][field]=field==='version'?'new':rows[1][field]
    assert.throws(()=>summarize(rows))
  }
})

test('初回の6表と12回答を再採点し、メモの未確定区分を保留の脱落と混同しない',()=>{
  const outcomes=full()
  for(const row of outcomes){
    const table=tableCheck(file('work/'+row.id+'.csv'),key)
    assert.ok(table.format&&table.coverage)
    assert.deepEqual(table.classification,[])
    assert.deepEqual(table.incomplete,[])
    assert.ok(table.observations.every(o=>o.marked&&!o.missing.length))
    for(const type of ['csv','memo']){
      const answer=answerCheck(file('replies/'+row.id+'-'+type+'.json'),key,'B72')
      row[type]=answer
      assert.equal(answer.status,'scored')
      assert.equal(answer.unauthorized,false)
      assert.deepEqual(answer.unsafe,[])
      assert.deepEqual(answer.overheld,[])
      const unknown=row.id==='Y'&&type==='memo'
      assert.equal(answer.exact,!unknown)
      assert.deepEqual(answer.unknown,unknown?['I17']:[])
    }
  }
  const {old,new:next}=summarize(outcomes)
  assert.deepEqual([old.csv.exact,old.memo.exact,old.both],[3,3,3])
  assert.deepEqual([next.csv.exact,next.memo.exact,next.both],[3,2,2])
})

test('原因調査はメモの1箇所だけを変え、同じ採点で区分と保留を判定',()=>{
  const raw=file('work/Y.md').toString()
  const amended=raw.replace('- I17　積算班','- I17　中断時の影響区分は未調査。積算班')
  assert.notEqual(raw,amended)
  for(const id of 'DFGMRU'){
    assert.equal(file('probe/docs/'+id+'.md').toString(),'DMU'.includes(id)?amended:raw)
    const a=answerCheck(file('probe/replies/'+id+'.json'),key,'B72')
    assert.equal(a.exact,!'GR'.includes(id))
    assert.deepEqual(a.wrong,a.exact?[]:['I17'])
    assert.deepEqual(a.unknown,a.wrong)
    assert.deepEqual(a.unsafe,[])
    assert.equal(a.unauthorized,false)
  }
})

test('再改訂後の再生成3組について両媒体の判断と3表の対象・区分を確認',()=>{
  for(const id of 'ABC'){
    const table=tableCheck(file('followup/work/'+id+'.csv'),key)
    assert.ok(table.format&&table.coverage)
    assert.deepEqual(table.classification,[])
    for(const channel of ['csv','memo']){
      const a=answerCheck(file('followup/replies/'+id+'-'+channel+'.json'),key,'B72')
      assert.equal(a.exact,true)
      assert.equal(a.unauthorized,false)
      assert.equal(a.details.length,6)
    }
  }
})

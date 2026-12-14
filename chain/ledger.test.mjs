import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {sha} from '../audit/package.mjs'
import {update,recoveryRows} from './ledger.mjs'
import {table} from './table.mjs'
const read=key=>fs.readFileSync(join(import.meta.dirname,key),'utf8')
const sheets=JSON.parse(read('observations.json'))
const series=JSON.parse(read('recovery.json'))
const result=update(sheets)
const find=(id,rows=result.rows)=>rows.find(x=>x.id===id)
test('903項目の再集計とCSVが一致し、旧結果と部分再検査を分離する',()=>{
  const {summary,rows}=result
  assert.deepEqual(summary,JSON.parse(read('summary.json')).summary)
  assert.deepEqual(rows,JSON.parse(read('ledger.json')))
  assert.equal(table(result),read('ledger.csv'))
  assert.equal(sha(JSON.stringify(rows)),summary.ledgerHash)
  assert.equal(new Set(rows.map(x=>x.id)).size,903)
  assert.deepEqual(summary.total,{goal:3420,designed:903,pass:883,fail:0,pending:20,excluded:0,gap:2517,
    replay:{'今回再実行':274,'一部再実行':5,'前回までの記録':624}})
  assert.equal(summary.changes.length,16)
  assert.ok(summary.changes.every(k=>k.previous===null&&k.current===true))
  assert.deepEqual(rows.filter(r=>r.replay==='一部再実行').map(r=>r.id).sort(),
    ['ROLE-013','LINK-001','SEC-040','SPR-005','SPR-007'].sort())
})
test('実機に依存する阻止2件と費用・実行環境・描画を合成検査で昇格させない',()=>{
  const {summary}=result
  assert.equal(find('SEC-053').history.ok,false)
  for(const id of ['SEC-053','SEC-056'])assert.equal(find(id).ok,null)
  assert.equal(summary.pending.filter(k=>k.startsWith('SK-')).length,7)
  assert.equal(summary.pending.filter(k=>k.startsWith('DOC-')).length,11)
  for(const id of ['SEC-053','SEC-056']){
    const draft=structuredClone(sheets)
    find(id,draft.security.rows).ok=true
    assert.throws(()=>update(draft))
  }
})
test('集約した副担当の不合格が主判定に現れ、試行件数では水増しされない',()=>{
  for(const [main,second] of [['SEC-006','REC-011'],['SEC-008','SPR-021']]){
    for(const mark of [false,null]){
      const data=structuredClone(sheets)
      find(second,data.sprint.rows).ok=mark
      const after=update(data)
      assert.equal(find(main,after.rows).ok,mark)
      assert.equal(find(main,after.rows).primaryResult,true)
      assert.equal(after.rows.length,903)
      assert.equal(after.summary.total.pass,882)
    }
  }
})
test('入力不足・重複・誤った項目・不明な判定・根拠欠落を集計前に止める',()=>{
  for(const mutate of [r=>r.pop(),r=>r.push(r[0]),r=>r[0].id='missing',r=>r[0].ok='true',r=>r[0].evidence={}]){
    for(const suite of Object.keys(sheets)){
      const draft=structuredClone(sheets)
      mutate(draft[suite].rows)
      assert.throws(()=>update(draft))
    }
  }
})
test('連続更新の記録から中間版欠落、逆順、復帰の取り違え、原本差異を検出する',()=>{
  assert.deepEqual(recoveryRows(series),sheets.recovery.rows)
  for(const change of [
    t=>t.results.splice(7,1),t=>t.results.reverse(),
    t=>t.results[26].payload=t.results[25].payload,t=>t.results[16].previous='0.15.0',
    t=>t.results[30].filesMatch=false,t=>t.original='0'.repeat(64),t=>t.restored='1'.repeat(64)
  ]){
    const draft=structuredClone(series)
    change(draft.tests.at(-1))
    assert.throws(()=>recoveryRows(draft))
  }
})
test('再試験の参照先は全て同じ項目の根拠に戻る',()=>{
  const refs=new Set()
  for(const row of result.rows.flatMap(k=>[k,...(k.also??[]).map(x=>x.row)])){
    for(const ref of row.refs.filter(p=>p.startsWith('chain/'))){
      const [,suite,index]=ref.match(/^chain\/observations\.json#\/(\w+)\/rows\/(\d+)$/)
      assert.equal(sheets[suite].rows[index].id,row.id)
      assert.ok(!refs.has(ref))
      refs.add(ref)
    }
  }
  assert.equal(refs.size,281)
})

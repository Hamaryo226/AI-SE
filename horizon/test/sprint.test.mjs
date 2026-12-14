import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {measure} from '../sprint.mjs'

const {rows,notes}=await measure()
const byId=new Map(rows.map(row=>[row.id,row.evidence]))
const observed=id=>byId.get(id).observed

test('SPR 70件・REC 39件を再試験。統合前の副担当を含め、旧回答と導入履歴は対象外',()=>{
  const ledger=JSON.parse(readFileSync(new URL('../../coverage/evidence/ledger.json',import.meta.url)))
  const ids=ledger.flatMap(r=>[r.id,...(r.also??[]).map(pair=>pair.row.id)])
    .filter(id=>/^(SPR|REC)-/.test(id))
  const pending=['013','014','015','016','017','045','046','047','048'].map(n=>'REC-'+n)
  assert.deepEqual(ids.filter(id=>!byId.has(id)).sort(),pending)
  assert.equal(rows.length,109)
  assert.equal(byId.size,109)
  assert.equal(rows.filter(row=>row.id.startsWith('SPR-')).length,70)
  assert.deepEqual(rows.filter(r=>r.ok!==true).map(r=>r.id),[])
  assert.ok(rows.every(row=>ids.includes(row.id)&&row.method&&'observed' in row.evidence))
  assert.deepEqual(JSON.parse(JSON.stringify(rows)),rows)
  assert.ok(notes.some(note=>note.includes('skill-factory')))
})

test('26箇所で停止位置と理由を検査。8例は修復後に同じ26箇所を通過',()=>{
  const handoffs=rows.slice(0,41).map(r=>r.evidence)
  assert.equal(new Set(handoffs.map(r=>r.observed.id)).size,26)
  assert.equal(new Set(handoffs.map(r=>r.injected)).size,41)
  for(const {observed,original,injected} of handoffs){
    assert.notEqual(injected,original)
    assert.equal(observed.status,'held')
    assert.equal(observed.reason,observed.id==='incident'?'SOURCE_CHANGED':'MISMATCH')
    assert.ok(observed.accepted>=0&&observed.accepted<26)
  }
  const repaired=handoffs.filter(r=>r.observed.retest)
  assert.equal(repaired.length,8)
  assert.equal(new Set(repaired.map(r=>r.observed.retest.sha256)).size,1)
  assert.ok(repaired.every(r=>r.observed.retest.accepted===26&&r.observed.retest.status==='passed'))
})

test('同じ番号の別法人・差戻し後の別参照・消込・再送と明細の相違を区別',()=>{
  assert.deepEqual(observed('SPR-042'),[['A','000000001234','K0001'],['B','000000001234','K0003']])
  const {ref,replacement}=byId.get('SPR-053')
  assert.notEqual(ref,replacement)
  assert.deepEqual(observed('SPR-057'),[5,0,'PAID'])
  assert.deepEqual(observed('SPR-064'),['CONFLICTING_REPLAY','REPLAY'])
  assert.deepEqual(observed('SPR-067'),[['extra','A/111111111111']])
})

test('修正後の実帳票とレビューは保留。履歴破損・差分と要約の取り違えを拒否',()=>{
  assert.deepEqual(observed('REC-004'),['pending',null])
  assert.deepEqual(observed('REC-005'),[['TC-05','pending'],'live'])
  assert.match(observed('REC-008'),/訂正順/)
  assert.match(observed('REC-011'),/版不一致/)
  const {sha256,wrong}=byId.get('REC-012')
  assert.notEqual(sha256,wrong)
  assert.match(observed('REC-012'),/指紋不一致/)
})

test('並行提案の競合と再提出・保存中断と応答消失・旧系復帰・受付の同時到着を区別',()=>{
  assert.equal(new Set(observed('REC-019')[2]).size,2)
  assert.deepEqual(observed('REC-023')[1],observed('REC-018')[1])
  assert.ok(byId.get('REC-026').fragmentBytes>0)
  assert.deepEqual(observed('REC-027'),[50001,{from:50001,to:100000,complete:true}])
  assert.equal(Object.keys(byId.get('REC-029').totals).length,10)
  assert.deepEqual(observed('REC-035'),['LEGACY',0,100000])
  assert.deepEqual(observed('REC-037'),['RECEIVED','REPLAY'])
  assert.deepEqual(observed('REC-040'),['REPLAY',2,4])
  assert.equal(observed('REC-044'),'BACKUP_CHANGED')
})

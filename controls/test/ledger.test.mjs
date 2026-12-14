import test from 'node:test'
import assert from 'node:assert/strict'
import {history,checkProducts,crosswalk,bytes} from '../ledger.mjs'
const read=k=>JSON.parse(bytes('../refreshed/evidence/'+k))
test('旧判定12件を一つずつ追跡し、欠落・重複・合格への置換を拒否',()=>{
  const {remaining,gates}=history()
  assert.equal(gates.pairs.length,12)
  const rows=crosswalk(remaining)
  assert.equal(rows.filter(r=>r.closed).length,0)
  for(const id of ['A04','A06','A07','A09'])assert.ok(rows.some(r=>r.acceptance===id))
  assert.throws(()=>crosswalk(remaining.slice(1)))
  assert.throws(()=>crosswalk([remaining[1],...remaining.slice(1)]))
  assert.throws(()=>crosswalk([{...remaining[0],ok:true},...remaining.slice(1)]))
})
test('実機票の件数だけでなく構成、経路、版、合成対照の開始記録を照合',()=>{
  for(const change of [
    (c,f)=>f.cells[0].id=f.cells[1].id,
    (c,f)=>f.handoffs.missing[1]=f.handoffs.missing[2],
    (c,f,o)=>o.release='0.16.9',
    c=>c.synthetic[0].rows.find(r=>r.id==='untrusted-deny').started=1,
    c=>c.synthetic[1].rows.find(r=>r.id==='error-allow').succeeded=0,
    c=>c.field[0].recorded=1,
    (c,f,o)=>o.deliverables.recorded=1
  ]){
    const args=['hook-coverage','field','office'].map(read)
    change(...args)
    assert.throws(()=>checkProducts(...args))
  }
})

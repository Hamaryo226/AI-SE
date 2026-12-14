import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { measure } from '../delivery.mjs'

const read = p => JSON.parse(readFileSync(new URL('../../'+p,import.meta.url)))
const {rows,notes} = await measure()
const byId = new Map(rows.map(r=>[r.id,r]))

test('DOC 101件のうち描画11件を除く90件だけを現行版で再試験',()=>{
  const old = read('coverage/evidence/ledger.json').filter(row=>row.area==='delivery')
  const pending = ['slide-body','notes','theme','slide-number','page-bounds','overlap',
    'garbled','table-loss','table-location','pixel-leak','pixel-missing'].map(k=>'DOC-'+k)
  assert.equal(old.length,101)
  assert.equal(rows.length,90)
  assert.deepEqual([...byId.keys()].sort(),old.map(r=>r.id).filter(id=>!pending.includes(id)).sort())
  assert.deepEqual(rows.filter(r=>r.ok!==true).map(r=>r.id),[])
  assert.ok(notes.some(text=>text.includes('実機') && text.includes('未検証')))
  assert.ok(rows.every(r=>r.method && Object.keys(r.evidence).length))
  assert.deepEqual(JSON.parse(JSON.stringify(rows)),rows)
})

test('カタログの試験番号と原本保全の全検出経路を一件ずつ追跡できる',()=>{
  const refs = new Set()
  const items = read('summit/office/quality-catalog.json').groups.flatMap(g=>g.items)
  for (const item of items) {
    const row = byId.get('DOC-'+item.id)
    if (!row) continue
    const {tests,preservation} = row.evidence
    assert.deepEqual(Object.keys(tests),item.tests)
    for (const ref of item.tests) {
      assert.equal(tests[ref],true)
      refs.add(ref)
    }
    if (item.id==='extract') {
      assert.deepEqual(preservation.map(b=>b.fields),[13,13])
      for (const b of preservation) assert.match(b.C7,/8桁.*切り詰めてはならない/)
    }
    if (!item.probes) continue
    assert.deepEqual(preservation.map(p=>p.probe),item.probes)
    for (const {probe,paths} of preservation) {
      const books = probe.startsWith('vba') ? ['xlsm-inert'] : ['xlsx','xlsm-inert']
      const expected = /protection|signature/.test(probe) ? books :
        books.flatMap(b=>[b+'/cells',b+'/drawings'])
      assert.deepEqual(paths,expected,probe)
    }
  }
  assert.equal(refs.size,48)
  assert.deepEqual([...refs].filter(k=>k.startsWith('V')).sort(),['V5','V6'])
})

test('合成した両OSの原本差・更新差を分離し、片方欠測・順序差では失敗扱いしない',()=>{
  for (const key of ['original','plan']) {
    const {different,same,order,missing,tests} = byId.get('DOC-pair-'+key).evidence
    assert.equal(tests.length,5)
    assert.ok(tests.every(t=>t.ok===true))
    assert.deepEqual(different.pair,{format:'xlsx',change:'cells',
      original:key!=='original',plan:key!=='plan',status:'不合格'})
    assert.equal(different.failed,2)
    for (const control of [same,order]) {
      assert.deepEqual([control.pair.original,control.pair.plan,control.recorded],[true,true,2])
    }
    assert.deepEqual([missing.pair.original,missing.pair.plan,missing.recorded],[null,null,1])
    for (const c of [different,same,order,missing]) {
      assert.equal(c.readyForReview,false)
      assert.equal(c.humanAcceptance,'未判定')
    }
  }
})

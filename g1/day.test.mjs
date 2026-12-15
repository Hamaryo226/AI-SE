import test from 'node:test'
import assert from 'node:assert/strict'
import {run} from './run.mjs'
import {original} from './original.mjs'

function delivered(r,expected) {
  assert.equal(r.stage,'delivered')
  assert.deepEqual(r.differences,[])
  assert.deepEqual(r.starts,['A','B'])
  assert.deepEqual(r.receipts,['A','B'].map(tenant => ({
    tenant,lines:expected.filter(row => row.tenant === tenant).map(row => row.payload)
  })))
}

test('正常日次 2法人5件 全明細と模擬受領',() => {
  const r = run('T30')
  const expected = original('T30').rows
  assert.deepEqual(r.prepared,expected)
  delivered(r,expected)
  assert.equal(r.lineCount,5)
  assert.equal(r.prepared.reduce((sum,row) => sum+row.fee,0),16609)
})

test('T28 既存4件の本文、新規だけ保留、理由と本文なし',() => {
  const r = run('T28')
  const expected = original('T28').rows
  const ready = r.prepared.filter(row => row.state === 'READY')
  const held = r.prepared.filter(row => row.state === 'HOLD')
  assert.deepEqual(ready,expected.slice(0,4))
  assert.equal(r.prepared.length,5)
  assert.equal(held.length,1)
  assert.deepEqual(held[0],expected[4])
  delivered(r,expected.slice(0,4))
})

for (const stage of ['creation','preflight']) test('T30 全法人停止 '+stage,() => {
  const r = run('T30',stage)
  assert.deepEqual(r.differences.map(d => d.contract),['K0001','K0005'])
  assert.deepEqual(r.differences.map(d => [d.expected.old,d.actual.old]),
    [['00001234','00005678'],['00005678','00001234']])
  assert.deepEqual({starts:r.starts,receipts:r.receipts},{starts:[],receipts:[]})
  assert.equal(r.stage,stage)
  if (stage === 'creation') {
    assert.deepEqual(r.events,['swap','read'])
    assert.equal(r.prepared,null)
  } else {
    assert.deepEqual(r.events,['read','prepared','swap','read'])
    assert.deepEqual(r.prepared,original('T30').rows)
  }
})

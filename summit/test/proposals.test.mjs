import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NumberMap } from '../lab/model.mjs'
import { compare, ReceiptTrial, search, searchData } from '../lab/proposals/compare.mjs'

const reader = { tenant: 'A', branch: '01', role: 'reader' }
const data = searchData()
const ids = (mode, query) => search(data, reader, mode, query).map(row => row.id)

test('LAB候補 旧番号の意図を長さから推定せず検索3案を比較する', () => {
  assert.deepEqual(ids(undefined, '00001234'), [])
  assert.deepEqual(ids('oldExact', '00001234'), ['000000001234'])
  assert.deepEqual(ids('newPrefix', '00001234'), ['000012340000'])
  assert.deepEqual(ids('currentPrefix', '00001234'), ['000012340000'])
  assert.deepEqual(ids('newExact', '00001234'), [])
  assert.deepEqual(ids('newExact', '123400001234'), ['123400001234'])
  assert.deepEqual(ids('newPrefix', '0000'), ['000000001234', '000012340000'])
  assert.deepEqual(ids('currentPrefix', ''), ['000000001234', '000012340000', '123400001234'])
  for (const mode of ['oldExact', 'newPrefix', 'newExact']) {
    for (const query of ['', ' ', '００００１２３４', '0000000012345', '77777777', 1234]) {
      assert.deepEqual(ids(mode, query), [])
    }
  }
  const unmapped = { ...data, numbers: new NumberMap([]) }
  assert.deepEqual(search(unmapped, reader, 'oldExact', '00001234'), [])
})

test('LAB候補 全検索方式で法人・支店・役割を先に制限する', () => {
  for (const mode of ['oldExact', 'newPrefix', 'newExact', 'currentPrefix']) {
    const q = mode === 'oldExact' ? '00001234' : '000000001234'
    for (const [tenant, fee] of [['A', 1005], ['B', 5000]]) {
      for (const role of ['reader', 'approver', 'clerk', 'unknown']) {
        const actor = { tenant, role, branch: '01' }
        assert.deepEqual(search(data, actor, mode, q), role === 'unknown' ? [] :
          [{ id: '000000001234', fee, renew: role === 'clerk' }])
        assert.deepEqual(search(data, { ...actor, branch: '02' }, mode, q), [])
      }
    }
  }
})

const batch = { day: '2026-12-13', requestId: 'X1', lines: ['000012340000001005', '000000010000008499'] }
test('LAB候補 送信元・受信経路・予定の独立照合と再送時の再検査', () => {
  const trial = new ReceiptTrial()
  for (const [sender, tenant] of [['source-A','B'], ['source-B','A'], ['unknown','A'], ['source-A','C']]) {
    assert.equal(trial.receive(sender, tenant, batch), 'ROUTE_MISMATCH')
  }
  const attempt = changes => trial.receive('source-A', 'A', { ...batch, ...changes })
  assert.equal(attempt({ day: '2026-12-14' }), 'UNSCHEDULED')
  assert.equal(attempt({ requestId: 'X2' }), 'UNSCHEDULED')
  assert.deepEqual(trial.rows, [])
  assert.equal(attempt({}), 'RECEIVED')
  const saved = trial.rows
  assert.equal(trial.receive('source-B', 'A', batch), 'ROUTE_MISMATCH')
  assert.equal(attempt({}), 'REPLAY')
  assert.equal(attempt({ lines: batch.lines.toReversed() }), 'DETAIL_MISMATCH')
  assert.equal(attempt({ lines: ['000012340000001006', batch.lines[1]] }), 'TOTAL_MISMATCH')
  assert.deepEqual(trial.rows, saved)
  const other = { ...batch, lines: ['000012340000005000', '999999990000001100'] }
  assert.equal(trial.receive('source-B', 'B', other), 'RECEIVED')
  assert.equal(trial.receive('source-B', 'B', other), 'REPLAY')
  assert.deepEqual(trial.rows.filter(row => row.memberId === '000000001234'), [
    { tenant: 'A', memberId: '000000001234', feeYen: 1005 },
    { tenant: 'B', memberId: '000000001234', feeYen: 5000 }
  ])
})

test('LAB候補 不正明細は全件を受領前に止め、同額の明細入替も検出する', () => {
  const trial = new ReceiptTrial()
  for (const [state, lines] of [
    ['COUNT_MISMATCH', batch.lines.slice(0, 1)],
    ['BAD_FIXED_WIDTH', [batch.lines[0], batch.lines[1].slice(1)]],
    ['ID_MAP_REQUIRED', [batch.lines[0], '777777770000008499']],
    ['DETAIL_MISMATCH', ['000012340000001006', '000000010000008498']]
  ]) {
    assert.equal(trial.receive('source-A', 'A', { ...batch, lines }), state)
    assert.deepEqual(trial.rows, [])
  }
  const mixed = [batch.lines[0], '999999990000001100']
  assert.equal(trial.receive('source-B', 'B', { ...batch, lines: mixed }), 'TOTAL_MISMATCH')
  assert.deepEqual(trial.rows, [])
  assert.equal(trial.receive('source-A', 'A', batch), 'RECEIVED')
  assert.equal(trial.rows.length, 2)
})

test('LAB候補 保存した比較表を再現し、3案と受領台帳の増減を照合する', () => {
  const report = compare()
  const saved = readFileSync(new URL('../lab/proposals/results.json', import.meta.url), 'utf8')
  assert.deepEqual(report, JSON.parse(saved))
  assert.equal(report.searches.length, 13)
  assert.equal(report.receipts.length, 14)
  assert.deepEqual(report.receipts.filter(row => row.added).map(row => [row.id, row.added, row.ledgerYen]),
    [['corrected', 2, 9504], ['other-tenant', 2, 15604]])
})

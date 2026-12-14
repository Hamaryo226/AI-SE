// Offline candidates only. No changes to the active model, screens or import ledger.
import { fixture, legacyRecord, migrate, NumberMap, parsePartner, screen } from '../model.mjs'

export function searchData() {
  const source = fixture()
  source.push({ ...source[0], memberId: '12340000', contract: 'K0005' })
  const { rows, register } = migrate(source)
  // The new-only account shares a suffix with an old number but has no mapping.
  rows.push({ ...rows[0], memberId: '123400001234', contract: 'K0006' })
  return { rows, numbers: new NumberMap(register) }
}

export function search({ rows, numbers }, actor, mode, query) {
  if (typeof query !== 'string') return []
  const visible = rows.map(row => screen(actor, row)).filter(Boolean)
  if (!visible.length) return []
  switch (mode) {
    case 'oldExact': {
      if (!/^[0-9]{8}$/.test(query)) return []
      const target = numbers.lookupNew(actor.tenant, query)
      return visible.filter(row => row.id === target)
    }
    case 'newPrefix':
      return /^[0-9]{1,12}$/.test(query) ? visible.filter(row => row.id.startsWith(query)) : []
    case 'newExact':
      return /^[0-9]{12}$/.test(query) ? visible.filter(row => row.id === query) : []
    case 'currentPrefix':
      return visible.filter(row => row.id.startsWith(query))
    default: return [] // No implicit mode derived from input length.
  }
}

// A separate, synthetic control sheet, never computed from the received lines.
const expected = new Map([
  ['A', { sender: 'source-A', count: 2, yen: 9504, items: [['00001234', 1005], ['00000001', 8499]] }],
  ['B', { sender: 'source-B', count: 2, yen: 6100, items: [['00001234', 5000], ['99999999', 1100]] }]
])
const day = '2026-12-13'
const requestId = 'X1'

export class ReceiptTrial {
  #batches = new Map()
  #numbers = new NumberMap(migrate(fixture()).register)
  get rows() { return structuredClone([...this.#batches.values()].flat()) }

  // sender comes from the transport, tenant from the receiving route. Neither is in the body.
  receive(sender, tenant, batch) {
    const control = expected.get(tenant)
    if (!control || sender !== control.sender) return 'ROUTE_MISMATCH'
    if (batch?.day !== day || batch.requestId !== requestId) return 'UNSCHEDULED'
    if (!Array.isArray(batch.lines) || batch.lines.length !== control.count) return 'COUNT_MISMATCH'
    const staged = []
    let yen = 0
    for (const line of batch.lines) {
      let item
      try { item = parsePartner(line) } catch { return 'BAD_FIXED_WIDTH' }
      const memberId = this.#numbers.lookupNew(tenant, item.id)
      if (!memberId) return 'ID_MAP_REQUIRED'
      staged.push({ tenant, memberId, feeYen: item.feeYen })
      yen += item.feeYen
    }
    if (yen !== control.yen) return 'TOTAL_MISMATCH'
    if (control.items.some(([id, fee], index) =>
      batch.lines[index].slice(0, 8) !== id || staged[index].feeYen !== fee)) return 'DETAIL_MISMATCH'
    // This trial has one fixed, ordered control sheet per key. Only an exact match gets here.
    const key = [tenant, day, requestId].join('/')
    if (this.#batches.has(key)) return 'REPLAY'
    this.#batches.set(key, staged)
    return 'RECEIVED'
  }
}

function receiptCases() {
  const body = tenant => fixture().filter(row => row.tenant === tenant).map(legacyRecord)
  const a = body('A'), b = body('B')
  const trial = new ReceiptTrial()
  return [
    ['wrong-route', 'source-A', 'B', a],
    ['wrong-sender', 'source-B', 'A', a],
    ['unknown-sender', 'unknown', 'A', a],
    ['wrong-body', 'source-B', 'B', a],
    ['same-number-mixed', 'source-B', 'B', [a[0], b[1]]],
    ['missing-row', 'source-A', 'A', a.slice(0, 1)],
    ['bad-last-row', 'source-A', 'A', [a[0], a[1].slice(1)]],
    ['unmapped', 'source-A', 'A', [a[0], '777777770000008499']],
    ['balanced-change', 'source-A', 'A', ['000012340000001006', '000000010000008498']],
    ['corrected', 'source-A', 'A', a],
    ['replay', 'source-A', 'A', a],
    ['changed-replay', 'source-A', 'A', ['000012340000001006', a[1]]],
    ['other-tenant', 'source-B', 'B', b],
    ['other-replay', 'source-B', 'B', b]
  ].map(([id, sender, tenant, lines]) => {
    const before = trial.rows.length
    const state = trial.receive(sender, tenant, { day, requestId, lines })
    const rows = trial.rows
    return { id, sender, tenant, lines, state, added: rows.length - before,
      ledgerCount: rows.length, ledgerYen: rows.reduce((sum, row) => sum + row.feeYen, 0) }
  })
}

export function compare() {
  const data = searchData()
  const modes = ['oldExact', 'newPrefix', 'newExact', 'currentPrefix']
  const queries = ['', '0000', '00001234', '000000001234', '123400001234', '77777777', '０', '0000000012345']
  const cases = queries.map(query => ['A', '01', 'reader', query])
  for (const [tenant, branch, role] of [['A','02','reader'], ['B','01','reader'],
    ['A','01','clerk'], ['A','01','approver'], ['A','01','unknown']]) {
    cases.push([tenant, branch, role, '00001234'])
  }
  const searches = cases.map(([tenant, branch, role, query]) => {
    const actor = { tenant, branch, role }
    const results = Object.fromEntries(modes.map(mode => [mode, search(data, actor, mode, query)]))
    return { actor, query, ...results }
  })
  return { scope: 'synthetic-model', decision: 'pending', searches, day, requestId, receipts: receiptCases() }
}

if (import.meta.main) console.log(JSON.stringify(compare(), null, 2))

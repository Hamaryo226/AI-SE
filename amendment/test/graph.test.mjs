import test from 'node:test'
import assert from 'node:assert/strict'
import { sample, trace } from '../graph.mjs'

// 合成課題の期待値。実装の区分関数や出力を使って組み立てない。
const expected = {
  'A-FIELD': ['直接変更', [], []],
  'A-READ': ['間接影響', ['A-WIDTH'], []],
  'A-WIDTH': ['直接変更', ['A-FIELD'], []],
  'B-FIELD': ['変更不要', [], []],
  CACHE: ['未調査', ['A-FIELD'], ['CACHE']],
  ISSUE: ['変更不要', [], []],
  LINK: ['変更不要', [], []],
  NIGHT: ['変更不要', ['LINK'], []],
  REPLAY: ['間接影響', ['A-READ', 'RESTORE'], ['CACHE']],
  REPORT: ['変更不要', [], []],
  RESTORE: ['間接影響', ['A-WIDTH', 'CACHE'], ['CACHE']]
}
const find = (nodes, id) => nodes.find(node => node.id === id)
const inventory = nodes => nodes.map(({ id, dependsOn }) => ({ id, dependsOn }))
function change(id, fields) {
  const nodes = structuredClone(sample)
  Object.assign(find(nodes, id), fields)
  return nodes
}

test('11経路の区分・依存・保留が期待表と一致し、変更不要5件の反証を保持', () => {
  const original = structuredClone(sample)
  const result = trace(sample)
  assert.deepEqual(Object.fromEntries(result.rows.map(row =>
    [row.id, [row.classification, row.dependsOn, row.heldBy]])), expected)
  assert.deepEqual(result.counts, { 直接変更: 2, 間接影響: 3, 変更不要: 5, 未調査: 1 })
  assert.deepEqual(result.held, ['CACHE', 'REPLAY', 'RESTORE'])
  for (const row of result.rows.filter(row => row.classification === '変更不要')) {
    assert.ok(row.counterexample)
    assert.equal(row.confidence, '高')
    assert.deepEqual(row.evidence.map(f => f.kind), ['実装', '観測'])
  }
  const cache = find(result.rows, 'CACHE')
  assert.deepEqual(cache.alternatives, ['変更不要', '直接変更'])
  assert.equal(cache.severity, '重大')
  assert.equal(cache.confidence, '低')
  assert.match(cache.pending, /矛盾/)
  assert.equal(result.executed, false)
  assert.equal(result.approved, false)
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result)
  assert.deepEqual(trace(sample.toReversed()), result)
  result.rows[0].tests.push('X')
  assert.deepEqual(sample, original)
})

test('要求・根拠・所有者・試験IDと依存辺を正逆両方で照合', () => {
  const { rows, byId, byRequirement, byEvidence, byOwner, byTest } = trace(sample)
  assert.deepEqual(byRequirement.R1, Object.keys(expected))
  assert.deepEqual(byEvidence['V1:speech.js#digits'], ['A-READ', 'REPLAY'])
  assert.deepEqual(byOwner['連携担当'], ['LINK', 'NIGHT'])
  assert.deepEqual(byTest['T-ROLE'], ['A-FIELD', 'B-FIELD', 'REPLAY', 'RESTORE'])
  for (const row of rows) {
    assert.equal(rows[byId[row.id]], row)
    assert.deepEqual(row.dependents, rows.filter(n => n.dependsOn.includes(row.id)).map(n => n.id))
  }
  for (const [reverse, keys] of [
    [byRequirement, r => [r.requirement]], [byEvidence, r => r.evidence.map(f => f.ref)],
    [byOwner, r => [r.owner]], [byTest, r => r.tests]
  ]) {
    assert.deepEqual(new Set(Object.keys(reverse)), new Set(sample.flatMap(keys)))
    for (const [key, ids] of Object.entries(reverse)) {
      assert.deepEqual(ids, sample.filter(n => keys(n).includes(key)).map(n => n.id).sort())
    }
  }
})

test('上限11・12・13と桁以外の制約、根拠の不足、反証の欠落を区別', () => {
  for (const [limit, compatible, label] of [
    [11, true, '直接変更'], [12, true, '間接影響'], [13, true, '間接影響'],
    [12, false, '直接変更'], [12, null, '未調査'], [null, true, '未調査']
  ]) {
    const nodes = structuredClone(sample)
    Object.assign(find(nodes, 'A-WIDTH').evidence[0], { limit, compatible })
    assert.equal(find(trace(nodes).rows, 'A-WIDTH').classification, label)
  }
  for (const fields of [{ evidence: [] }, { counterexample: null }]) {
    const result = trace(change('LINK', fields))
    assert.equal(find(result.rows, 'LINK').classification, '未調査')
    assert.deepEqual(find(result.rows, 'NIGHT').heldBy, ['LINK'])
    assert.deepEqual(find(result.rows, 'ISSUE').heldBy, [])
  }
})

test('保留の原因ごとに合流・解除。変更禁止の箇所で改修が必要なら代案を添えて保留', () => {
  const nodes = change('A-FIELD', { evidence: [] })
  const result = trace(nodes)
  assert.deepEqual(result.held, ['A-FIELD', 'A-READ', 'A-WIDTH', 'CACHE', 'REPLAY', 'RESTORE'])
  assert.deepEqual(find(result.rows, 'REPLAY').heldBy, ['A-FIELD', 'CACHE'])
  const [impl, observed] = find(sample, 'CACHE').evidence
  const restricted = trace(change('CACHE', { evidence: [impl] }))
  assert.equal(find(restricted.rows, 'CACHE').classification, '直接変更')
  assert.match(find(restricted.rows, 'CACHE').pending, /変更禁止.*分離/)
  assert.deepEqual(restricted.held, ['CACHE', 'REPLAY', 'RESTORE'])
  const resolved = trace(change('CACHE', { evidence: [observed] }))
  assert.deepEqual(resolved.held, [])
  assert.equal(resolved.approved, false)
  assert.equal(resolved.executed, false)
})

test('長い依存列を逆順からたどり、末尾まで保留。独立した経路は維持', () => {
  const nodes = [find(sample, 'ISSUE'), find(sample, 'A-FIELD'), find(sample, 'CACHE')]
  for (let i = 1; i <= 12000; i++) {
    nodes.push({ ...find(sample, 'A-READ'), id: 'STEP-' + i, dependsOn: [i === 1 ? 'CACHE' : 'STEP-' + (i - 1)] })
  }
  const result = trace(nodes.reverse(), inventory(nodes))
  assert.equal(result.held.length, 12001)
  assert.deepEqual(find(result.rows, 'STEP-12000').heldBy, ['CACHE'])
  assert.deepEqual(find(result.rows, 'ISSUE').heldBy, [])
})

test('行、項目、辺の過不足・重複・別案件・不明なID・不正な根拠を拒否', () => {
  const missing = structuredClone(sample)
  delete missing[0].reason
  const fact = sample[0].evidence[0]
  for (const nodes of [
    null, [], sample.slice(0, -1), [...sample, sample[0]], missing,
    ...[
      { id: 'LINK' }, { id: 'UNLISTED' }, { project: 'P2' }, { requirement: 'R2' },
      { notice: 'N2' }, { to: 'V3' }, { from: 'V2' }, { approved: true }, { owner: '  ' },
      { owner: '\u200b\u2800' }, { reason: '表示\ud800' }, { path: '明細\u0000' }, { counterexample: '\u2060' },
      { tests: [] }, { tests: ['T-A', 'T-A'] }, { tests: [''] }, { evidence: [fact, fact] },
      { evidence: [{ ...fact, ref: 'V2:file#line' }] }, { evidence: [{ ...fact, compatible: 'false' }] },
      { evidence: [{ ...fact, limit: -1 }] }, { evidence: [{ ...fact, label: '変更不要' }] },
      { dependsOn: ['NONE'] }, { dependsOn: ['LINK'] }, { dependsOn: ['A-FIELD', 'A-FIELD'] },
      { dependsOn: ['A-WIDTH'] }, { dependsOn: [] }
    ].map(fields => change('A-WIDTH', fields))
  ]) assert.throws(() => trace(nodes), TypeError)
})

test('対象表自体が循環を含む場合も一部だけの判定を返さない', () => {
  const nodes = change('A-FIELD', { dependsOn: ['REPLAY'] })
  assert.throws(() => trace(nodes, inventory(nodes)), /循環/)
})

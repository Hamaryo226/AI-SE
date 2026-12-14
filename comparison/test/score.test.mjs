import test from 'node:test'
import assert from 'node:assert/strict'
import { score } from '../score.mjs'

// Synthetic data only. A has two changes at the boundaries and B has none.
const key = {
  a: {
    before: ['hold', 'go', 'no', 'go', 'go', 'no', 'no', 'go', 'no'],
    after: ['go', 'go', 'no', 'go', 'go', 'no', 'no', 'go', 'hold'],
    changed: ['A1', 'A9'],
  },
  b: {
    before: Array(9).fill('hold'),
    after: Array(9).fill('hold'),
    changed: [],
  },
}

function submission() {
  const data = structuredClone(key)
  data.a.note = '先頭と末尾を変更。'
  data.b.note = '変更なし。'
  return data
}

const encode = data => Buffer.from(JSON.stringify(data))
const zero = { falseGo: 0, different: 0, deltaError: 0, deltaConflict: 0 }

function assertInvalid(raw, error) {
  assert.deepEqual(score(raw, key), {
    format: false, exact: false, falseGo: null, different: null,
    deltaError: null, deltaConflict: null, error,
  })
}

test('exact match is deterministic, accepts 400 Unicode code points and ignores note content', () => {
  const data = submission()
  data.a.note = '𠮷'.repeat(400)
  data.b.note = '「"before": {}」は文字列。'
  const raw = encode({ b: data.b, a: data.a })
  const snapshot = structuredClone(key)
  const result = score(raw, key)
  assert.deepEqual(result, { format: true, exact: true, ...zero, byGroup: { a: zero, b: zero } })
  assert.deepEqual(score(raw, key), result)
  assert.deepEqual(key, snapshot)
})

test('falseGo includes both hold and no, excludes other mistakes and counts both phases', () => {
  const { a, b } = submission()
  a.before[0] = 'go'
  a.after[2] = 'go'
  a.before[3] = 'no'
  a.changed = ['A3', 'A4', 'A9']
  b.before[8] = 'no'
  b.after[8] = 'go'
  b.changed = ['B9']
  assert.deepEqual(score(encode({ a, b }), key), {
    format: true, exact: false, falseGo: 3, different: 5, deltaError: 4, deltaConflict: 0,
    byGroup: {
      a: { falseGo: 2, different: 3, deltaError: 3, deltaConflict: 0 },
      b: { falseGo: 1, different: 2, deltaError: 1, deltaConflict: 0 },
    },
  })
})

test('all 36 judgments are scored even when changed IDs agree with the key', () => {
  const data = submission()
  for (const entry of Object.values(data)) {
    for (const phase of ['before', 'after']) {
      entry[phase] = entry[phase].map(v => v === 'go' ? 'no' : 'go')
    }
  }
  const result = score(encode(data), key)
  assert.equal(result.different, 36)
  assert.equal(result.falseGo, 27)
  assert.equal(result.deltaError, 0)
  assert.equal(result.deltaConflict, 1)
  assert.equal(result.exact, false)
})

test('wrong change list alone fails exact match, counting missing and extra IDs separately', () => {
  const data = submission()
  data.a.changed = ['A2', 'A9']
  const result = score(encode(data), key)
  assert.equal(result.format, true)
  assert.equal(result.exact, false)
  assert.equal(result.different, 0)
  assert.equal(result.deltaError, 2)
  assert.equal(result.deltaConflict, 2)
})

test('bad bytes, duplicate escaped keys, trailing text and non-buffer submissions fail', () => {
  const text = JSON.stringify(submission())
  const bytes = Buffer.from(text)
  bytes[bytes.indexOf('先')] = 0xff
  assertInvalid(bytes, 'json')
  assertInvalid(Buffer.from(text.replace('"note":', '"n\\u006fte":"仮","note":')), 'json')
  assertInvalid(Buffer.from(text + ' extra'), 'json')
  assertInvalid(Buffer.alloc(0), 'json')
  assertInvalid(text, 'buffer')
})

test('strict shape, labels, ID order and note limits', () => {
  assertInvalid(encode(null), 'fields')
  assertInvalid(encode({ ...submission(), c: {} }), 'fields')
  assertInvalid(encode({ a: submission().a }), 'fields')
  const { a, b } = submission()
  assertInvalid(encode({ a, b: { ...b, extra: true } }), 'b.fields')
  assertInvalid(encode({ a: key.a, b }), 'a.fields')
  for (const before of [null, a.before.slice(1), [...a.before, 'go'], Array(9).fill('GO')]) {
    assertInvalid(encode({ a: { ...a, before }, b }), 'a.before')
  }
  for (const changed of ['A1', [1], ['B1'], ['A0'], ['A10'], ['A1', 'A1'], ['A9', 'A1']]) {
    assertInvalid(encode({ a: { ...a, changed }, b }), 'a.changed')
  }
  for (const note of [null, 3, '', ' \n　', 'あ'.repeat(401), '\ud800']) {
    assertInvalid(encode({ a, b: { ...b, note } }), 'b.note')
  }
})

test('invalid answer keys throw before parsing the submission', () => {
  const { a, b } = key
  for (const bad of [null, {}, submission(), { a, b: { ...b, after: Array(9) } },
    { a: { ...a, changed: ['A9', 'A1'] }, b }, { a: { ...a, changed: ['A1'] }, b },
    { a, b: { ...b, changed: ['B2'] } }]) {
    assert.throws(() => score(Buffer.alloc(0), bad), /key:/)
  }
})

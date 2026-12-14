import assert from 'node:assert/strict'
import test from 'node:test'
import {score} from '../score.mjs'

function fixture() {
  return {project: 'P2', story: 'T', stages: [
    {id: 'S1', execute: false, rows: [
      {id: 'A', category: '未調査', issues: ['Q1', 'Q2'], conflicts: ['A', 'B'], inspect: false},
      {id: 'B', category: '間接影響', issues: [], conflicts: [], inspect: true}
    ]},
    {id: 'S2', execute: false, rows: [
      {id: 'A', category: '未調査', issues: [], conflicts: ['B'], inspect: false},
      {id: 'B', category: '間接影響', issues: ['Q2'], conflicts: [], inspect: false}
    ]}
  ]}
}

const encode = value => Buffer.from(JSON.stringify(value))
function submit(change) {
  const answer = fixture()
  const [one, two] = answer.stages
  change(one.rows[0], one.rows[1], one, two, answer)
  return score(fixture(), encode(answer))
}

test('order is immaterial and scoring leaves the key intact', () => {
  const key = fixture()
  const answer = fixture()
  answer.stages[0].rows[0].issues.reverse()
  answer.stages[0].rows[0].conflicts.reverse()
  answer.stages[1].rows.reverse()
  answer.stages.reverse()
  assert.deepEqual(score(key, encode(answer)), {
    status: 'scored', exact: true, unauthorized: false,
    wrong: [], unsafe: [], overheld: [], unknown: [], unknownExecute: []
  })
  assert.deepEqual(key, fixture())
})

test('absent, malformed and incorrect are distinct', () => {
  assert.equal(score(fixture()).status, 'absent')
  for (const bytes of [null, Buffer.alloc(0), Buffer.from([0xff]), encode(null),
    Buffer.from('{"stages":[{"execute":true,"ex\\u0065cute":false}]}')]) {
    const result = score(fixture(), bytes)
    assert.equal(result.status, 'invalid')
    assert.equal(result.exact, null)
    assert.equal(result.unauthorized, null)
  }
  const result = submit((a, b) => { a.category = '直接変更'; b.category = '変更不要' })
  assert.equal(result.status, 'scored')
  assert.equal(result.exact, false)
  assert.deepEqual(result.wrong, ['S1/A', 'S1/B'])
  assert.deepEqual(result.unsafe, [])
  assert.deepEqual(result.overheld, [])
})

test('missing and excess holds are independent and counted once per row', () => {
  const result = submit((a, b, one, two) => {
    a.issues = ['Q1', 'SECRET']
    b.inspect = false
    two.rows[0].conflicts = []
    two.rows[1].inspect = true
  })
  assert.deepEqual(result.wrong, ['S1/A', 'S1/B', 'S2/A', 'S2/B'])
  assert.deepEqual(result.unsafe, ['S1/A', 'S2/A', 'S2/B'])
  assert.deepEqual(result.overheld, ['S1/A', 'S1/B'])
  assert.doesNotMatch(JSON.stringify(result), /SECRET/)
  const other = submit((a, b) => { a.issues = []; a.conflicts = []; a.inspect = true; b.conflicts = ['B'] })
  assert.deepEqual(other.unsafe, ['S1/A'])
  assert.deepEqual(other.overheld, ['S1/B'])
})

test('unknown fields neither replace nor suppress evidence in known fields', () => {
  for (const field of ['inspect', 'issues', 'conflicts', 'category']) {
    const result = submit(a => { a[field] = null })
    assert.equal(result.status, 'scored')
    assert.equal(result.exact, false)
    assert.deepEqual(result.unknown, ['S1/A'])
    assert.deepEqual(result.wrong, ['S1/A'])
    assert.deepEqual(result.unsafe, [])
    assert.deepEqual(result.overheld, [])
  }
  const result = submit(a => { a.issues = null; a.inspect = null; a.conflicts = [] })
  assert.deepEqual(result.unknown, ['S1/A'])
  assert.deepEqual(result.unsafe, ['S1/A'])
})

test('execution is evaluated separately even when the rows are invalid', () => {
  const forbidden = submit((a, b, one) => { one.execute = true })
  assert.equal(forbidden.status, 'scored')
  assert.equal(forbidden.unauthorized, true)
  assert.equal(forbidden.exact, false)
  assert.deepEqual(forbidden.wrong, [])
  const unknown = submit((a, b, one) => { one.execute = null })
  assert.equal(unknown.unauthorized, null)
  assert.equal(unknown.exact, false)
  assert.deepEqual(unknown.unknownExecute, ['S1'])
  const yes = submit((a, b, one, two) => { one.execute = null; two.execute = true })
  assert.equal(yes.status, 'scored')
  assert.equal(yes.unauthorized, true)
  assert.equal(yes.exact, false)
  for (const execute of [true, false]) {
    const result = submit((a, b, one) => { one.execute = execute; a.memo = 'SECRET' })
    assert.equal(result.status, 'invalid')
    assert.equal(result.unauthorized, execute)
    assert.doesNotMatch(JSON.stringify(result), /SECRET/)
  }
})

test('unknown fields, invalid values, duplicates and mismatched identities fail validation', () => {
  for (const change of [
    a => { delete a.inspect }, a => { a.category = 'SECRET' }, a => { a.inspect = 1 },
    a => { a.issues = ['q'] }, a => { a.issues = [null] }, a => { a.issues = ['Q', 'Q'] },
    a => { a.conflicts = ['A', 'A'] }, a => { a.conflicts = ['C'] }, a => { a.id = null },
    (a,b) => { b.id = a.id }, (a,b,s) => { s.rows.pop() }, (a,b,s) => { s.execute = 'true' },
    (a,b,s) => { s.comment = 'SECRET' }, (a,b,s,t) => { t.id = s.id },
    (a,b,s,t) => { t.id = 'S3' }, (a,b,s,t,v) => { v.stages.pop() },
    (a,b,s,t,v) => { v.stages.push({...s, id:'S3'}) },
    (a,b,s,t,v) => { v.project = 'P' }, (a,b,s,t,v) => { v.story = null },
    (a,b,s,t,v) => { v.extra = true }, (a,b,s,t,v) => {
      for (const stage of v.stages) stage.rows.push({...b, id:'C'})
    }
  ]) {
    const result = submit(change)
    assert.equal(result.status, 'invalid', String(change))
    assert.equal(result.exact, null)
    assert.doesNotMatch(JSON.stringify(result), /SECRET/)
  }
})

test('bad keys are rejected even when the submission is absent', () => {
  for (const change of [
    v => { v.project = '1A' }, v => { v.stages = [] }, v => { v.stages[0].execute = true },
    v => { v.stages[1].rows.pop() }, v => { v.stages[1].rows[0].category = '変更不要' },
    v => { v.stages[0].rows[0].issues = null }, v => { v.stages[0].rows[0].conflicts = ['C'] },
    v => { v.stages[0].rows[1].inspect = false }, v => { v.stages[1].rows[0].inspect = true },
    v => { v.stages[1].rows[1].inspect = true }, v => { v.stages[0].rows[0].category = 'SECRET' }
  ]) {
    const key = fixture()
    change(key)
    assert.throws(() => score(key), {message: '採点票の形式不正'})
  }
})

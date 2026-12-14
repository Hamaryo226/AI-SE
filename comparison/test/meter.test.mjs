import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {measure} from '../meter.mjs'

// 計算試験専用。実際の割当、成果物、計測票は読み書きしない。
const hash = s => createHash('sha256').update('synthetic-only/' + s).digest('hex')
const fields = ['inputTokens', 'outputTokens', 'elapsedMs', 'costMicroYen']
function fixture() {
  const schedule = [], observations = []
  const conditionHash = hash('conditions')
  for (const trial of [1, 2, 3]) {
    for (const arm of ['X', 'Y', 'N']) {
      for (const stage of ['initial', 'revised']) {
        for (const [task, repeat] of [['create', 1], ['use', 1], ['use', 2]]) {
          if (arm === 'N' && task === 'create') continue
          const id = 'demo' + schedule.length
          const inputHash = hash(arm === 'N' ? 'exam' : arm + stage + (task === 'create' ? 'guide' : trial))
          schedule.push({id, arm, stage, task, trial, repeat, inputHash, conditionHash})
          observations.push({id, inputHash, conditionHash, outputHash: hash('output' + id),
            quality: true, receipt: hash('receipt' + id),
            inputTokens: [90, 100, 7][trial - 1] * repeat,
            outputTokens: [300, 21, 40][trial - 1] * repeat,
            elapsedMs: [120, 23, 5][trial - 1] * repeat, costMicroYen: trial * repeat})
        }
      }
    }
  }
  return [schedule, observations]
}

test('合成48行を16組に分け、各反復の3試行ごとに中央値、最長時間、総額を計算', () => {
  const [schedule, rows] = fixture()
  const result = measure(schedule, rows)
  assert.equal(result.status, 'complete')
  assert.equal(result.expected, 48)
  assert.equal(result.measured, 48)
  assert.equal(result.quality, true)
  assert.equal(result.superiority, null)
  assert.equal(result.groups.length, 16)
  assert.equal(new Set(result.groups.flatMap(g => g.ids)).size, 48)
  for (const {arm, stage, task, repeat, ids, metrics} of result.groups) {
    const members = schedule.filter(p => p.arm === arm && p.stage === stage &&
      p.task === task && p.repeat === repeat)
    assert.deepEqual(members.map(p => p.trial), [1, 2, 3])
    assert.deepEqual(ids, members.map(p => p.id))
    assert.deepEqual(metrics, {
      inputTokens: {measured: 3, value: 90 * repeat},
      outputTokens: {measured: 3, value: 40 * repeat},
      elapsedMs: {measured: 3, value: 120 * repeat},
      costMicroYen: {measured: 3, value: String(6 * repeat)}
    })
  }
})

test('割当順、記入順、JSON欄の順によらず同じ出力。成果物と原票の変更は記録に反映', () => {
  const [schedule, rows] = fixture()
  const result = measure(schedule, rows)
  const reversed = rows.map(r => Object.fromEntries(Object.entries(r).reverse()))
  assert.equal(JSON.stringify(measure(schedule.toReversed(), reversed)), JSON.stringify(result))
  assert.deepEqual(measure(schedule, rows.toReversed()), result)
  for (const k of ['outputHash', 'receipt']) {
    const changed = structuredClone(rows)
    changed[1][k] = hash('other')
    assert.notEqual(measure(schedule, changed).recordHash, result.recordHash)
  }
})

test('品質の採点だけがある全欠測は未判定。測定されたゼロと区別する', () => {
  const [schedule, rows] = fixture()
  for (const row of rows) {
    row.receipt = null
    for (const k of fields) row[k] = null
  }
  const missing = measure(schedule, rows)
  assert.equal(missing.status, 'unmeasured')
  assert.equal(missing.measured, 0)
  assert.equal(missing.superiority, null)
  for (const group of missing.groups) {
    for (const k of fields) assert.deepEqual(group.metrics[k], {measured: 0, value: null})
  }
  rows[0].inputTokens = 0
  assert.throws(() => measure(schedule, rows))
  for (const row of rows) {
    row.receipt = hash('zero' + row.id)
    for (const k of fields) row[k] = 0
  }
  const zero = measure(schedule, rows)
  assert.equal(zero.status, 'complete')
  for (const k of fields) assert.equal(zero.groups[0].metrics[k].value, k === 'costMicroYen' ? '0' : 0)
})

test('単独の欠測はその組と指標だけ保留。品質の未確認、不合格を保持し優位は判定しない', () => {
  for (const key of fields) {
    const [schedule, rows] = fixture()
    rows[0][key] = null
    rows[0].quality = null
    const result = measure(schedule, rows)
    assert.equal(result.status, 'partial')
    assert.equal(result.measured, 48)
    assert.equal(result.quality, null)
    const affected = result.groups.find(g => g.ids.includes(rows[0].id))
    assert.equal(affected.quality, null)
    assert.deepEqual(affected.metrics[key], {measured: 2, value: null})
    assert.equal(result.groups.flatMap(g => Object.values(g.metrics)).filter(m => m.value === null).length, 1)
    rows.find(r => r.id === affected.ids[2]).quality = false
    const failed = measure(schedule, rows)
    assert.equal(failed.quality, false)
    assert.equal(failed.groups.find(g => g.ids.includes(rows[0].id)).quality, false)
    assert.equal(failed.superiority, null)
  }
})

test('総費用の桁上がりと安全な整数の上限3件を丸めない', () => {
  const [schedule, rows] = fixture()
  for (const [value, total] of [[33333334, '100000002'], [Number.MAX_SAFE_INTEGER, '27021597764222973']]) {
    for (const row of rows) row.costMicroYen = value
    assert.equal(measure(schedule, rows).groups[0].metrics.costMicroYen.value, total)
  }
})

test('行と欄の過不足、担当の入替、同一枠の重複、誤った段階・試行・反復を拒否', () => {
  const [schedule, rows] = fixture()
  for (const list of [schedule, rows]) {
    const bad = copy => list === schedule ? measure(copy, rows) : measure(schedule, copy)
    assert.throws(() => bad(list.slice(1)))
    assert.throws(() => bad([...list, list[0]]))
    assert.throws(() => bad([list[1], ...list.slice(1)]))
    for (const patch of [{id: 'other'}, {extra: true}, {inputHash: hash('wrong')}]) {
      assert.throws(() => bad([{...list[0], ...patch}, ...list.slice(1)]))
    }
  }
  for (const patch of [{arm: 'N'}, {stage: 'other'}, {task: 'use'}, {repeat: 2}, {trial: 4}, {trial: 2}]) {
    assert.throws(() => measure([{...schedule[0], ...patch}, ...schedule.slice(1)], rows))
  }
  ;[rows[0].id, rows[1].id] = [rows[1].id, rows[0].id]
  assert.throws(() => measure(schedule, rows))
})

test('計画と票を揃えても異条件や同じ組への別入力の混入を拒否', () => {
  for (const [key, value] of [['id', 'XX'], ['conditionHash', hash('other run')], ['inputHash', hash('other input')]]) {
    for (const i of [0, 1, 3, 12, 47]) {
      const [schedule, rows] = fixture()
      schedule[i][key] = rows[i][key] = value
      assert.throws(() => measure(schedule, rows))
    }
  }
})

test('別条件、原票再用、資料・成果物の流用、不正な値と欠欄を拒否', () => {
  const [schedule, rows] = fixture()
  const other = rows.at(-1)
  for (const receipt of [null, 'abc', other.receipt, other.inputHash, other.conditionHash, other.outputHash]) {
    assert.throws(() => measure(schedule, [{...rows[0], receipt}, ...rows.slice(1)]))
  }
  for (const patch of [{quality: 1}, {outputHash: 'A'.repeat(64)}, {conditionHash: hash('other')}]) {
    assert.throws(() => measure(schedule, [{...rows[0], ...patch}, ...rows.slice(1)]))
  }
  for (const k of fields) {
    for (const value of [-1, -0, 0.25, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1', true]) {
      assert.throws(() => measure(schedule, [{...rows[0], [k]: value}, ...rows.slice(1)]))
    }
    const partial = {...rows[0]}
    delete partial[k]
    assert.throws(() => measure(schedule, [partial, ...rows.slice(1)]))
  }
})

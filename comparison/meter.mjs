import {createHash} from 'node:crypto'

const fields = ['inputTokens', 'outputTokens', 'elapsedMs', 'costMicroYen']
const planKeys = ['id', 'arm', 'stage', 'task', 'trial', 'repeat', 'inputHash', 'conditionHash']
const observedKeys = ['id', 'inputHash', 'conditionHash', 'outputHash', 'quality', ...fields, 'receipt']
const pin = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const count = v => v === null || (Number.isSafeInteger(v) && v >= 0 && !Object.is(v, -0))
const expected = 48 // X/Y 各6回作成、N/X/Y 各12回利用

function check(valid) {
  if (!valid) throw Error('割当、入出力、実行条件、計測票を確認してください。')
}

function index(rows, keys) {
  check(Array.isArray(rows) && rows.length === expected)
  const byId = new Map()
  for (const row of rows) {
    check(row && typeof row === 'object' && !Array.isArray(row) &&
      Object.keys(row).length === keys.length && keys.every(k => Object.hasOwn(row, k)))
    check(typeof row.id === 'string' && /^[a-z0-9]+$/.test(row.id) && !byId.has(row.id))
    check(pin(row.inputHash) && pin(row.conditionHash))
    byId.set(row.id, row)
  }
  return byId
}

// 3件の和が安全な整数の範囲を超える場合にも、十進8桁ずつ加算して文字列にする。
function costSum(values) {
  const base = 100000000
  let high = 0, low = 0
  for (const n of values) {
    low += n % base
    high += (n - n % base) / base
  }
  high += Math.floor(low / base)
  return high ? String(high) + String(low % base).padStart(8, '0') : String(low)
}

function metric(rows, key) {
  const values = rows.map(r => r[key]).filter(x => x !== null).sort((a, b) => a - b)
  const value = values.length !== 3 ? null :
    key === 'costMicroYen' ? costSum(values) : key === 'elapsedMs' ? values[2] : values[1]
  return {measured: values.length, value}
}

function quality(rows) {
  if (rows.some(r => r.quality === false)) return false
  return rows.every(r => r.quality === true) ? true : null
}

// conditionHash は試験種別と実行条件を含む事前資料の指紋。原票の真正性や
// inputHash に対応する設問・作成物の実体は別途照合する。優位性は判定しない。
export function measure(schedule, observations) {
  const plan = index(schedule, planKeys)
  const observed = index(observations, observedKeys)
  const conditionHash = schedule[0].conditionHash
  const reserved = new Set([conditionHash])
  const slots = new Map()
  const inputs = new Map()
  const digest = createHash('sha256')
  let measured = 0
  for (const id of [...plan.keys()].sort()) {
    const p = plan.get(id), o = observed.get(id)
    const {arm, stage, task, trial, repeat, inputHash} = p
    check(['X', 'Y', 'N'].includes(arm) && ['initial', 'revised'].includes(stage) &&
      [1, 2, 3].includes(trial) && (task === 'create' ? arm !== 'N' && repeat === 1 :
        task === 'use' && [1, 2].includes(repeat)))
    check(o && p.conditionHash === conditionHash && o.conditionHash === conditionHash &&
      o.inputHash === inputHash && pin(o.outputHash) && [true, false, null].includes(o.quality) &&
      fields.every(k => count(o[k])))
    const slot = [arm, stage, task, trial, repeat].join('/')
    check(!slots.has(slot))
    slots.set(slot, o)
    // 作成は同一依頼・同じ版の指針で3回。利用は同じ作成物で2回。対照は全て同じ設問。
    const inputKey = arm === 'N' ? 'N' : [arm, stage, task, task === 'create' ? 0 : trial].join('/')
    check(!inputs.has(inputKey) || inputs.get(inputKey) === inputHash)
    inputs.set(inputKey, inputHash)
    reserved.add(inputHash)
    reserved.add(o.outputHash)
    if (fields.some(k => o[k] !== null)) {
      check(o.receipt !== null)
      measured++
    }
    digest.update(JSON.stringify([planKeys.map(k => p[k]), observedKeys.map(k => o[k])]))
  }
  for (const {receipt} of observations) {
    if (receipt === null) continue
    check(pin(receipt) && !reserved.has(receipt))
    reserved.add(receipt)
  }

  // 48通りの枠に重複なく48件入ったので、各反復について独立に3試行を集計できる。
  const groups = []
  function add(arm, stage, task, repeat) {
    const rows = [1, 2, 3].map(trial => slots.get([arm, stage, task, trial, repeat].join('/')))
    const metrics = Object.fromEntries(fields.map(k => [k, metric(rows, k)]))
    groups.push({arm, stage, task, repeat, ids: rows.map(r => r.id), quality: quality(rows), metrics})
  }
  for (const stage of ['initial', 'revised']) {
    for (const arm of ['N', 'X', 'Y']) {
      if (arm !== 'N') add(arm, stage, 'create', 1)
      add(arm, stage, 'use', 1)
      add(arm, stage, 'use', 2)
    }
  }
  const complete = observations.every(r => fields.every(k => r[k] !== null))
  const status = complete ? 'complete' : measured ? 'partial' : 'unmeasured'
  return {status, expected, measured, quality: quality(observations), superiority: null,
    conditionHash, recordHash: digest.digest('hex'), groups}
}

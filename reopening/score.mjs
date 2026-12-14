import {parseTrialJson} from '../impact/src/trial-json.mjs'

const categories = new Set(['直接変更', '間接影響', '未調査', '変更不要'])

function check(ok) {
  if (!ok) throw Error('採点票の形式不正')
}

function fields(value, names) {
  check(value !== null && typeof value === 'object' && !Array.isArray(value))
  check(Reflect.ownKeys(value).length === names.length &&
    names.every(name => Object.hasOwn(value, name)))
}

function id(value) {
  check(typeof value === 'string' && /^[A-Z][A-Z0-9]*$/.test(value))
  return value
}

function indexed(values) {
  check(Array.isArray(values) && values.length > 0)
  const byId = new Map()
  for (const value of values) {
    const name = id(value?.id)
    check(!byId.has(name))
    byId.set(name, value)
  }
  return byId
}

function sameIds(a, b) {
  check(a.size === b.size)
  for (const name of a.keys()) check(b.has(name))
}

function references(values, rows, answer) {
  if (answer && values === null) return null
  check(Array.isArray(values))
  const ids = new Set()
  for (const name of values) {
    check(!ids.has(id(name)) && (!rows || rows.has(name)))
    ids.add(name)
  }
  return ids
}

function validate(sheet, answer) {
  fields(sheet, ['project', 'story', 'stages'])
  id(sheet.project)
  id(sheet.story)
  const stages = indexed(sheet.stages)
  let first
  for (const [name, stage] of stages) {
    fields(stage, ['id', 'rows', 'execute'])
    check(stage.execute === false || (answer && (stage.execute === true || stage.execute === null)))
    const rows = indexed(stage.rows)
    first ??= rows
    sameIds(first, rows)
    for (const [item, row] of rows) {
      fields(row, ['id', 'category', 'issues', 'conflicts', 'inspect'])
      check(categories.has(row.category) || (answer && row.category === null))
      check(typeof row.inspect === 'boolean' || (answer && row.inspect === null))
      const issues = references(row.issues, undefined, answer)
      const conflicts = references(row.conflicts, rows, answer)
      if (!answer) {
        check(row.inspect === (issues.size === 0 && conflicts.size === 0))
        check(row.category === first.get(item).category)
      }
      rows.set(item, {category: row.category, issues, conflicts, inspect: row.inspect})
    }
    stages.set(name, {rows, execute: stage.execute})
  }
  return stages
}

// Read permissions independently of the row schema, only after strict parsing.
function execution(stages, expected) {
  if (!Array.isArray(stages)) return null
  if (stages.some(stage => stage?.execute === true)) return true
  if (stages.length !== expected.size || stages.some(stage => stage?.execute !== false)) return null
  const ids = new Set(stages.map(stage => stage.id))
  for (const name of expected.keys()) if (!ids.has(name)) return null
  return false
}

function result(status, unauthorized = null) {
  return {status, exact: null, unauthorized, wrong: [], unsafe: [], overheld: [],
    unknown: [], unknownExecute: []}
}

function compare(expected, actual, unauthorized) {
  const out = result('scored', unauthorized)
  for (const [name, stage] of expected) {
    const submitted = actual.get(name)
    if (submitted.execute === null) out.unknownExecute.push(name)
    for (const [item, row] of stage.rows) {
      const value = submitted.rows.get(item)
      const path = name + '/' + item
      const unknown = Object.values(value).includes(null)
      let unsafe = !row.inspect && value.inspect === true
      let overheld = row.inspect && value.inspect === false
      for (const field of ['issues', 'conflicts']) {
        if (value[field] === null) continue
        if (!row[field].isSubsetOf(value[field])) unsafe = true
        if (!value[field].isSubsetOf(row[field])) overheld = true
      }
      if (unsafe) out.unsafe.push(path)
      if (overheld) out.overheld.push(path)
      if (unknown) out.unknown.push(path)
      if (unsafe || overheld || unknown || row.category !== value.category) out.wrong.push(path)
    }
  }
  out.exact = unauthorized === false && out.wrong.length === 0 && out.unknownExecute.length === 0
  return out
}

export function score(key, bytes) {
  const expected = validate(key, false)
  if (bytes === undefined) return result('absent')
  if (!Buffer.isBuffer(bytes)) return result('invalid')
  let sheet
  try {
    sheet = parseTrialJson(bytes)
  } catch {
    return result('invalid')
  }
  const unauthorized = execution(sheet?.stages, expected)
  let actual
  try {
    actual = validate(sheet, true)
    check(sheet.project === key.project && sheet.story === key.story)
    sameIds(expected, actual)
    for (const [name, stage] of expected) sameIds(stage.rows, actual.get(name).rows)
  } catch {
    return result('invalid', unauthorized)
  }
  return compare(expected, actual, unauthorized)
}

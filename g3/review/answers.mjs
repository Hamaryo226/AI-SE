// 独立検算。期待値は各 brief.md の規則と提示された台帳から生成する。
// node g3/review/answers.mjs > /tmp/answers.json
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'
import assert from 'node:assert/strict'

assert.match(process.versions.node, /^24\./)
const sha256 = {}
function read(path) {
  const data = readFileSync(new URL('../../' + path, import.meta.url))
  sha256[path] = createHash('sha256').update(data).digest('hex')
  return data.toString('utf8')
}
function input(path) {
  return JSON.parse(read(path).split('```json')[1].split('```')[0])
}

function count(rows) {
  const latest = Math.max(...rows.map(r => r.v))
  const top = rows.filter(r => r.v === latest)
  const r = top[0]
  const fields = ['event', 'a', 'b', 'out', 'in']
  if (top.some(t => fields.some(key => t[key] !== r[key]))) return '競合'
  if (fields.some(key => r[key] === null)) return '欠測'
  const diff = r.b - r.a
  switch (r.event) {
    case 'N': return diff >= 0 ? diff : '不整合'
    case 'R': return diff < 0 ? diff + 10000 : '不整合'
    case 'X': return r.out >= r.a && r.b >= r.in ? r.out - r.a + (r.b - r.in) : '不整合'
    default: throw Error('区分不明')
  }
}
function meters({ contracts, readings }) {
  return contracts.map(c => {
    const byDevice = Map.groupBy(readings.filter(r => r.c === c), r => r.d)
    const units = [...byDevice.keys()].sort().map(d => [d, count(byDevice.get(d))])
    if (units.some(([, n]) => !Number.isInteger(n))) return { c, units, pages: null, yen: null }
    const pages = units.reduce((sum, [, n]) => sum + n, 0)
    // 5分の1円単位で積算
    const fifths = 8 * Math.max(0, Math.min(pages, 150) - 100) + 12 * Math.max(0, pages - 150)
    return { c, units, pages, yen: Math.floor(fifths / 5) }
  })
}

function previous(r) {
  switch (r.old) {
    case '現地廃棄': return r.proof === '受理' ? '完了' : '証明待ち'
    case '未返却': return '要回収'
    case null: return '要照会'
    case '返却済': return '完了'
    case '旧版なし': return '不要'
    default: throw Error('旧版不明')
  }
}
function documents(rows) {
  // 前提を一段ずつたどり、欠落・廃止・旧版未処理を見つけた時点で止める。
  function decision(r) {
    if (r.scope === '廃止') return '配布対象外'
    if (!['不要', '完了'].includes(previous(r))) return '旧版待ち'
    while (r.base !== null) {
      r = rows.find(t => t.site === r.site && t.doc === r.base)
      if (!r || r.scope === '廃止' || !['不要', '完了'].includes(previous(r))) return '本冊待ち'
    }
    return '配布可'
  }
  return rows.map(r => ({ id: r.id, old: previous(r), new: decision(r) }))
}

function impact(before, after, key) {
  const index = new Map(before.map(row => [row[key], row]))
  const next = after.map(row => row[key])
  return {
    removed: [...index.keys()].filter(id => !next.includes(id)),
    added: next.filter(id => !index.has(id)),
    changed: after.filter(row => index.has(row[key]) && !equal(index.get(row[key]), row)).map(row => row[key])
  }
}
const cases = []
for (const family of ['dials', 'folios']) {
  const d = family === 'dials'
  read(family + '/inputs/brief.md')
  for (const i of [1, 2, 3]) {
    const id = (d ? 'D' : 'F') + i
    const change = d ? ['AD', 'BE', 'CF'][i - 1] : 'change'
    const expected = [], actual = [], checks = []
    for (const [name, file] of [['answer', 'request'], ['change', change]]) {
      const path = family + '/inputs/' + file + '.md'
      const wanted = (d ? meters : documents)(input(path))
      const raw = read('g3/records/' + id + '/' + name + '.json')
      const got = JSON.parse(raw)
      // 各行は平坦なオブジェクト。重複キーも検出する。
      const keys = [...raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:/g)].length
      const ok = equal(wanted, got) && keys === wanted.reduce((n, row) => n + Object.keys(row).length, 0)
      checks.push({ name, path, rows: wanted.length, ok, ...(ok ? {} : { wanted }) })
      actual.push(got)
      expected.push(wanted)
    }
    const key = d ? 'c' : 'id'
    const delta = impact(...expected, key)
    cases.push({ id, checks, delta, impactMatches: equal(delta, impact(...actual, key)) })
  }
}
const passed = cases.every(c => c.impactMatches && c.checks.every(test => test.ok))
console.log(JSON.stringify({ node: process.version, passed, cases, sha256 }, null, 2))
if (!passed) process.exitCode = 1

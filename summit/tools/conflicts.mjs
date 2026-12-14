// A06.4 exercises the same file operations as office/conflicts.mjs, in a fresh directory.
import assert from 'node:assert/strict'
import { existsSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runConflictCommand } from '../office/conflicts.mjs'
import { extract, update } from '../office/documents.mjs'
import { digest } from '../office/package.mjs'

const template = new URL('../office/templates/impact.xlsx', import.meta.url)
const snapshot = readFileSync(template)
assert.equal(digest(snapshot), '0f155077f8ca69c96cc191a38c242a4ad98cb4e7133875f33b6f8ed6ddaf5ed3')
const sheet = 'xl/worksheets/sheet1.xml', sheetName = '影響調査表'
const refs = ['C8', 'D16', 'D17', 'B25', 'C25', 'D25']
const changes = (from, to) => Object.fromEntries(refs.map(ref => [ref, { base: from[ref], value: to[ref] }]))
const cases = []
let outputsWhileHeld = 0
using folder = mkdtempDisposableSync(join(tmpdir(), 'AI-SE A06 同期-'))
const files = new Map()
function preserve(name, bytes) {
  const path = join(folder.path, name)
  writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 })
  files.set(path, Buffer.from(bytes))
  return path
}

for (const authority of ['excel', 'structured']) {
  const fromExcel = authority === 'excel'
  const initial = preserve(authority + '-基準.xlsx', snapshot)
  function trial(id, edits, data, both = [], nonAuthority = [], previous = null, base = initial) {
    const name = authority + '-' + id
    const common = readFileSync(base)
    const old = extract(common, sheet, refs)
    const left = { ...old, ...edits }, right = { ...old, ...data }
    const workbook = Object.keys(edits).length ? update(common, { sheet, changes: changes(old, left) }).output : common
    const config = JSON.stringify({ sheet, sheetName, originalSHA256: digest(workbook), changes: changes(old, right) })
    const excel = preserve(name + '-案.xlsx', workbook)
    const plan = preserve(name + '-案.json', config)
    const report = join(folder.path, name + '-照合.json')
    const destination = join(folder.path, name + (fromExcel ? '-出力.json' : '-出力.xlsx'))
    const inputs = [authority, base, excel, plan, report]
    const result = runConflictCommand(previous ? ['recheck', ...previous, excel, plan, report] : ['check', ...inputs])
    const expectedHold = Boolean(both.length || nonAuthority.length)
    assert.deepEqual(result, {
      authority, status: expectedHold ? 'hold' : 'ready',
      sha256: { base: digest(common), excel: digest(workbook), structured: digest(config) },
      changed: { excel: Object.keys(edits), structured: Object.keys(data) },
      conflicts: { both, nonAuthority }
    })
    assert.deepEqual(JSON.parse(readFileSync(report)), result)
    const apply = () => runConflictCommand(['apply', ...inputs, destination])
    if (expectedHold) {
      assert.throws(apply, /同期保留/)
      if (existsSync(destination)) outputsWhileHeld++
    } else {
      const { savedSHA256 } = apply()
      const saved = readFileSync(destination)
      assert.equal(digest(saved), savedSHA256)
      const actual = fromExcel ? JSON.parse(saved).values : extract(saved, sheet, refs)
      assert.deepEqual(actual, fromExcel ? left : right)
      if (!fromExcel) assert.equal(extract(saved, sheet, ['E25']).E25, '未承認')
      assert.throws(apply, { code: 'EEXIST' })
      assert.deepEqual(readFileSync(destination), saved)
      result.savedSHA256 = savedSHA256
    }
    cases.push({ id, ...result })
    return { inputs, next: fromExcel ? excel : destination }
  }
  const first = { C8: 'Excel側の案' }, second = { C8: '構造化側の案' }
  trial('unchanged', {}, {})
  trial('excelOnly', first, {}, [], fromExcel ? [] : ['C8'])
  trial('structuredOnly', {}, second, [], fromExcel ? ['C8'] : [])
  trial('agreement', first, first)
  trial('collision', first, second, ['C8'])
  trial('separate', first, { D16: '個別変更' }, [], [fromExcel ? 'D16' : 'C8'])
  const left = { ...first, D16: '旧番号', D17: '保留', D25: '一致' }
  const right = { ...second, D16: '新番号', B25: '0.2', D25: '一致' }
  const mixed = trial('mixed', left, right, ['C8', 'D16'], [fromExcel ? 'B25' : 'D17'])
  const agreed = { C8: '合意案', D16: '旧番号' }
  const revised = trial('recheck', { ...agreed, D17: '保留', ...(fromExcel ? { B25: '0.2' } : {}), D25: '一致' },
    { ...agreed, ...(fromExcel ? {} : { D17: '保留' }), B25: '0.2', D25: '一致' }, [], [], mixed.inputs)
  trial('recurrence', first, second, ['C8'], [], null, revised.next)
}
assert.deepEqual(readFileSync(template), snapshot)
const sourceOverwrites = [...files].filter(([path, bytes]) => !readFileSync(path).equals(bytes)).length
assert.equal(sourceOverwrites, 0)
assert.equal(outputsWhileHeld, 0)
const held = cases.filter(row => row.status === 'hold').length
console.log(JSON.stringify({
  criterion: 'A06.4', scope: 'synthetic-xlsx-local', total: cases.length, applied: cases.length - held,
  held, sourceOverwrites, outputsWhileHeld, cases, office: 'not-assessed', humanAcceptance: 'pending'
}, null, 2))

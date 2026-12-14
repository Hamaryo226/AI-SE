import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runConflictCommand } from '../office/conflicts.mjs'
import { update } from '../office/documents.mjs'
import { digest } from '../office/package.mjs'

const path = name => fileURLToPath(new URL('../' + name, import.meta.url))
const book = readFileSync(path('office/templates/impact.xlsx'))
const sheet = 'xl/worksheets/sheet1.xml', sheetName = '影響調査表'
const changes = (value, second = '調整中') => ({ C8: { base: '調整中', value }, D16: { base: '調整中', value: second } })
const workbook = (...args) => update(book, { sheet, changes: changes(...args) }).output
const plan = (...args) => JSON.stringify({ sheet, sheetName, changes: changes(...args) })

function fixture(t, held = true) {
  const dir = mkdtempDisposableSync(join(tmpdir(), '非公開 同期確認-'))
  t.after(() => dir.remove())
  const file = name => join(dir.path, name)
  const base = file('基準.xlsx'), excel = file('編集.xlsx'), config = file('計画.json')
  const report = file('報告.json'), output = file('候補.json')
  writeFileSync(base, book)
  writeFileSync(excel, workbook('非公開Excel'))
  writeFileSync(config, plan(held ? '非公開計画' : '調整中'))
  return { file, base, excel, config, report, output, args: ['excel', base, excel, config, report] }
}

test('A06.4 正本別9件を再現し、原本保持と保留10件、反映8件を保存記録と照合', () => {
  const generated = execFileSync(process.execPath, [path('tools/conflicts.mjs')])
  assert.deepEqual(generated, readFileSync(path('evidence/conflicts.json')))
  const result = JSON.parse(generated)
  assert.deepEqual([result.total, result.held, result.applied, result.sourceOverwrites, result.outputsWhileHeld], [18, 10, 8, 0, 0])
  for (const mode of ['excel', 'structured']) {
    const rows = result.cases.filter(row => row.authority === mode)
    assert.equal(new Set(rows.map(row => row.id)).size, 9)
    const row = id => rows.find(r => r.id === id)
    assert.equal(row('recurrence').sha256.base, mode === 'excel' ? row('recheck').sha256.excel : row('recheck').savedSHA256)
    assert.equal(row('recurrence').status, 'hold')
    assert.equal(row('separate').status, 'hold')
  }
})

test('A06.4 CLIが保留とエラーを区別し、値・パスは診断に含めず、保留報告での反映を拒否', t => {
  const { args, report, output, base, excel, config } = fixture(t)
  function run(status, ...params) {
    const response = spawnSync(process.execPath, [path('office/conflicts.mjs'), ...params], { encoding: 'utf8' })
    assert.equal(response.status, status)
    assert.doesNotMatch(response.stderr + response.stdout, /非公開|調整中|影響調査表/)
    return response
  }
  const initial = run(2, 'check', ...args)
  const saved = readFileSync(report)
  assert.deepEqual(JSON.parse(initial.stdout), {
    authority: 'excel', status: 'hold',
    sha256: { base: digest(readFileSync(base)), excel: digest(readFileSync(excel)), structured: digest(readFileSync(config)) },
    changed: { excel: ['C8'], structured: ['C8'] }, conflicts: { both: ['C8'], nonAuthority: [] }
  })
  assert.deepEqual(JSON.parse(saved), JSON.parse(initial.stdout))
  assert.match(run(1, 'check', ...args).stderr, /既に存在/)
  assert.deepEqual(readFileSync(report), saved)
  assert.match(run(1, 'apply', ...args, output).stderr, /保留/)
  assert.equal(existsSync(output), false)
})

test('A06.4 正本変更、3版のいずれかの差し替え、報告の書き換えで反映を拒否', t => {
  const { args, base, excel, config, report, output, file } = fixture(t, false)
  assert.equal(runConflictCommand(['check', ...args]).status, 'ready')
  const stale = /前回報告/
  assert.throws(() => runConflictCommand(['apply', 'structured', ...args.slice(1), file('逆転.xlsx')]), stale)
  for (const [source, wrong] of [
    [base, update(book, { sheet, changes: { B25: { base: '未記入', value: '別版' } } }).output],
    [excel, workbook('新たな修正')], [config, plan('調整中') + '\n'], [report, '{}']
  ]) {
    const prior = readFileSync(source)
    writeFileSync(source, wrong)
    assert.throws(() => runConflictCommand(['apply', ...args, output]), stale)
    assert.equal(existsSync(output), false)
    writeFileSync(source, prior)
  }
  runConflictCommand(['apply', ...args, output])
  assert.equal(JSON.parse(readFileSync(output)).values.C8, '非公開Excel')
})

test('A06.4 再照合で対象の削除、正本側だけへの巻き戻し、他項目の編集を拒否し両案の一致を要求', t => {
  const { args, file, excel } = fixture(t)
  runConflictCommand(['check', ...args])
  const next = file('解消案.json'), report = file('再照合.json')
  const recheck = () => runConflictCommand(['recheck', ...args, excel, next, report])
  for (const [config, error] of [
    [JSON.stringify({ sheet, sheetName, changes: { D16: changes('調整中').D16 } }), /範囲/],
    [plan('調整中'), /未一致.*C8/],
    [plan('別の案'), /未一致.*C8/],
    [plan('非公開Excel', '別の案'), /保留箇所以外.*D16/]
  ]) {
    writeFileSync(next, config)
    assert.throws(recheck, error)
    assert.equal(existsSync(report), false)
  }
  writeFileSync(next, plan('非公開Excel'))
  assert.equal(recheck().status, 'ready')
})

test('A06.4 前回ブックと計画の不一致、シート名の未指定・誤り、図形指定、重複キーで報告を作らない', t => {
  const { args, config, report } = fixture(t)
  const valid = JSON.parse(plan('非公開計画'))
  for (const [input, error] of [
    [{ ...valid, changes: { C8: { base: '非公開Excel', value: '別案' } } }, /基準値/],
    [{ ...valid, sheetName: undefined }, /シート名/],
    [{ ...valid, sheetName: '別紙' }, /シート名/],
    [{ ...valid, drawings: [{}] }, /図形/],
    ['{"changes":{},"changes":{}}', /重複/]
  ]) {
    writeFileSync(config, typeof input === 'string' ? input : JSON.stringify(input))
    assert.throws(() => runConflictCommand(['check', ...args]), error)
    assert.equal(existsSync(report), false)
  }
})

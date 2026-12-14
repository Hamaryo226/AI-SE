import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runConflictCommand as run } from '../office/conflicts.mjs'
import { pack, unpack, xml } from '../office/package.mjs'

const template = readFileSync(new URL('../office/templates/impact.xlsx', import.meta.url))
const sheet = 'xl/worksheets/sheet1.xml'
const rels = 'xl/_rels/workbook.xml.rels'
const base = '調整中'
const plan = value => JSON.stringify({ sheet, sheetName: '影響調査表', changes: { C8: { base, value } } })
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

// Build the edited package without going through the synchronizer's own writer.
function workbook(value, redirect = false) {
  const parts = unpack(template)
  function replace(name, before, after) {
    const source = xml(parts, name)
    assert.ok(source.includes(before))
    parts.set(name, Buffer.from(source.replace(before, after)))
  }
  replace(sheet, 'r="C8" s="10" t="str"><x:v>調整中', 'r="C8" s="10" t="s"><x:v>0')
  const table = text => Buffer.from('<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<si><t>' + text + '</t></si></sst>')
  parts.set('xl/sharedStrings.xml', table(redirect ? base : value))
  if (redirect) {
    parts.set('xl/text.xml', table(value))
    replace(rels, '/xl/sharedStrings.xml', '/xl/text.xml')
    replace('[Content_Types].xml', '</Types>', '<Override PartName="/xl/text.xml" ' +
      'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>')
  }
  return pack(parts)
}

function files(t) {
  const folder = mkdtempDisposableSync(join(tmpdir(), 'AI-SE 競合監査-'))
  t.after(() => folder.remove())
  return (name, bytes) => {
    const path = join(folder.path, name)
    if (bytes !== undefined) writeFileSync(path, bytes, { flag: 'wx' })
    return path
  }
}

test('A06.4 structured 照合後に保護または未対応の文字列で保存を停止し、原本を保持', t => {
  const file = files(t)
  const parts = unpack(template)
  const source = xml(parts, sheet)
  parts.set(sheet, Buffer.from(source.replace('<x:mergeCells>', '<x:sheetProtection sheet="1"/><x:mergeCells>')))
  const common = file('基準.xlsx', template)
  for (const [name, bytes, value, error] of [
    ['保護', pack(parts), '合意', /保護/], ['文字列', template, '_x0041_', /出力できない/]
  ]) {
    const input = file(name + '.xlsx', bytes)
    const config = file(name + '.json', plan(value))
    const report = file(name + '報告.json')
    const args = ['structured', common, input, config, report]
    assert.equal(run(['check', ...args]).status, 'ready')
    const output = file(name + '反映.xlsx')
    assert.throws(() => run(['apply', ...args, output]), error)
    assert.equal(existsSync(output), false)
    assert.deepEqual(readFileSync(input), bytes)
  }
})

for (const authority of ['excel', 'structured']) {
  test('A06.4 ' + authority + ' 共有文字列の参照先が別部品なら旧値による照合を拒否', t => {
    const file = files(t)
    const common = file('基準.xlsx', template)
    const input = file('編集.xlsx', workbook('Excel案'))
    const config = file('計画.json', plan('構造化案'))
    const wrong = file('別表.xlsx', workbook('Excel案', true))
    const report = file('報告.json')
    for (const [from, to] of [[common, wrong], [wrong, input]]) {
      assert.throws(() => run(['check', authority, from, to, config, report]), /共有文字列/)
      assert.equal(existsSync(report), false)
    }
    const result = run(['check', authority, common, input, config, report])
    assert.equal(result.status, 'hold')
    assert.deepEqual(result.conflicts.both, ['C8'])
  })

  test('A06.4 ' + authority + ' 共有文字列の終了タグに空白があっても次の編集値を見落とさない', t => {
    const file = files(t)
    const parts = unpack(workbook('Excel案'))
    const table = 'xl/sharedStrings.xml'
    parts.set(table, Buffer.from(xml(parts, table).replace('<si><t>Excel案</t></si>',
      '<si><t>先頭</t></si ><si><t>Excel案</t></si><si><t>調整中</t></si>')))
    parts.set(sheet, Buffer.from(xml(parts, sheet).replace('r="C8" s="10" t="s"><x:v>0',
      'r="C8" s="10" t="s"><x:v>1')))
    const inputs = [authority, file('基準.xlsx', template), file('編集.xlsx', pack(parts)),
      file('計画.json', plan('構造化案')), file('報告.json')]
    const report = run(['check', ...inputs])
    assert.deepEqual(report.conflicts.both, ['C8'])
    const output = file(authority === 'excel' ? '反映.json' : '反映.xlsx')
    assert.throws(() => run(['apply', ...inputs, output]), /保留/)
    assert.equal(existsSync(output), false)
  })

  test('A06.4 ' + authority + ' 別版の保留報告・再照合報告の流用と入力への保存を拒否', t => {
    const file = files(t)
    const common = file('基準.xlsx', template)
    const input = file('編集.xlsx', workbook('Excel案'))
    const config = file('計画.json', plan('構造化案'))
    const agreed = file('再提出.xlsx', workbook('合意'))
    const revised = file('再提出.json', plan('合意'))
    const held = file('保留.json'), ready = file('一致.json')
    const other = file('別の基準.xlsx', workbook(base))
    const heldOther = file('別の保留.json'), readyOther = file('別の一致.json')
    const output = file(authority === 'excel' ? '反映.json' : '反映.xlsx')
    const before = [common, input, config, agreed, revised, other].map(path => [path, readFileSync(path)])
    for (const [from, report] of [[common, held], [other, heldOther]]) {
      assert.equal(run(['check', authority, from, input, config, report]).status, 'hold')
    }
    assert.throws(() => run(['apply', authority, common, input, config, held, output]), /保留/)
    assert.equal(existsSync(output), false)
    const recheck = report => run(['recheck', authority, common, input, config, report, agreed, revised, ready])
    assert.throws(() => recheck(heldOther), /前回報告/)
    assert.equal(existsSync(ready), false)
    assert.equal(recheck(held).status, 'ready')
    assert.equal(run(['check', authority, other, agreed, revised, readyOther]).status, 'ready')
    const apply = (report, target) => run(['apply', authority, common, agreed, revised, report, target])
    assert.throws(() => apply(readyOther, output), /前回報告/)
    assert.equal(existsSync(output), false)
    assert.throws(() => apply(ready, authority === 'excel' ? revised : agreed), { code: 'EEXIST' })
    const result = apply(ready, output)
    const saved = readFileSync(output)
    assert.equal(result.savedSHA256, hash(saved))
    if (authority === 'excel') assert.equal(JSON.parse(saved).values.C8, '合意')
    else assert.deepEqual(unpack(saved), unpack(readFileSync(agreed)))
    for (const [path, bytes] of before) assert.deepEqual(readFileSync(path), bytes)
  })
}

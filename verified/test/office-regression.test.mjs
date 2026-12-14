import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { extract, reconcile, update } from '../office/documents.mjs'
import { synchronize } from '../office/synchronization.mjs'
import { digest, unpack, pack, xml } from '../office/package.mjs'

const office = name => fileURLToPath(new URL('../office/' + name, import.meta.url))
const book = readFileSync(office('templates/impact.xlsx'))
const sheet = 'xl/worksheets/sheet1.xml'
const rels = 'xl/_rels/workbook.xml.rels'
const sheetName = '影響調査表'
const base = '調整中'
const edits = { C8: { base, value: '更新' } }
const plan = { sheet, sheetName, changes: edits }
const sync = (mode, plan, input = book) => synchronize(mode, input, JSON.stringify(plan))
function modify(file, before, after) {
  const parts = unpack(book)
  const source = xml(parts, file)
  assert.ok(source.includes(before))
  parts.set(file, Buffer.from(source.replace(before, after)))
  return pack(parts)
}

test('A06 更新計画の重複項目と不正UTF-8を両方向で拒否し、値を診断に含めない', () => {
  const directives = [
    '{"sheet":"' + sheet + '","changes":{"C8":{"base":"調整中","value":"案1"},"C8":{"base":"調整中","value":"案2"}}}',
    '{"sheet":"' + sheet + '","changes":{"C8":{"base":"調整中","value":"案1","va\\u006cue":"案2"}}}',
    Buffer.concat([Buffer.from('{"sheet":"' + sheet + '","changes":{"C8":{"base":"調整中","value":"'), Buffer.from([255]), Buffer.from('"}}}')]),
    '{"value":"診断禁止"xyz}'
  ]
  for (const mode of ['structured','excel']) for (const [i, bytes] of directives.entries()) {
    assert.throws(() => synchronize(mode, book, bytes), err => {
      assert.match(err.message, i < 2 ? /重複/ : /JSON/)
      assert.doesNotMatch(err.message, /案1|案2|診断禁止/)
      return true
    })
  }
})

test('A06 限定した更新計画の欠落、空指定、未知の指示は成功扱いしない', () => {
  for (const invalid of [
    { ...plan, sheeet: sheet }, { ...plan, changes: [] }, { ...plan, changes: {} },
    { ...plan, changes: {C8:{...edits.C8, baseValue:'別版'}} },
    { ...plan, changes: {C8:{...edits.C8, value:'\ud800'}} },
    { ...plan, drawings: {} }, { ...plan, drawings: [{part:'abc', png:'', text:'別案'}] }
  ]) assert.throws(() => sync('structured', invalid))
  assert.throws(() => sync('excel', { ...plan, changes: { 診断禁止: edits.C8 } }), err =>
    err.message.includes('セル参照') && !err.message.includes('診断禁止'))
})

test('A06 旧値・Excel・構造化データが一致、一方の変更、同値変更、双方の衝突を全て検査', () => {
  const values = ['','甲','乙']
  for (const authority of ['excel','structured']) {
    let allowed = 0
    for (const from of values) for (const excel of values) for (const structured of values) {
      const [master, alternate] = authority === 'excel' ? [excel, structured] : [structured, excel]
      const compare = () => reconcile(from, excel, structured, authority)
      if (alternate === from || alternate === master) {
        assert.equal(compare(), master)
        allowed++
      } else {
        assert.throws(compare, master === from ? /正本以外/ : /双方/)
      }
    }
    assert.equal(allowed, 15)
  }
})

test('A06 シート名と部品の対応と入力版を照合し、相対・絶対ターゲットを許可', () => {
  for (const input of [book, modify(rels, '/xl/worksheets/sheet1.xml','worksheets/sheet1.xml')]) {
    const pinned = { ...plan, originalSHA256: digest(input) }
    const result = sync('structured', pinned, input)
    assert.equal(result.report.original, digest(input))
    assert.equal(extract(result.output, sheet, ['C8']).C8, '更新')
    assert.throws(() => sync('excel', pinned, result.output), /入力ブックの版/)
    assert.throws(() => sync('structured', pinned, result.output), /入力ブックの版/)
    const same = sync('structured', plan, result.output)
    assert.deepEqual(same.report.changed, [])
    assert.equal(JSON.parse(sync('excel', plan, result.output).output).values.C8, '更新')
  }
})

test('A06 別シート、差し替えた関連先、重複参照、外部参照、種類不一致を拒否', () => {
  const target = 'Target="/xl/worksheets/sheet1.xml"'
  const sheets = [
    modify('xl/workbook.xml', sheetName,'別の様式'),
    modify(rels, target, 'Target="/xl/worksheets/sheet2.xml"'),
    modify(rels, '</Relationships>', '<Relationship Id="alias" ' + target + '/></Relationships>'),
    modify(rels, target, target + ' TargetMode="External"'),
    modify(rels, '/relationships/worksheet"', '/relationships/chartsheet"')
  ]
  for (const mode of ['structured','excel']) {
    assert.throws(() => sync(mode, { ...plan, sheetName:'別のシート' }), /シート名/)
    for (const input of sheets) assert.throws(() => sync(mode, plan, input), /シート名/)
  }
})

test('A06 複数の衝突を一括表示し、正常な変更も含めて未出力で両方の原本を保持', () => {
  using folder = mkdtempDisposableSync(join(tmpdir(), '試験 同期-'))
  const source = join(folder.path,'原本.xlsx'), config = join(folder.path,'計画.json')
  const changed = update(book, {sheet,changes:{C8:{base,value:'秘密甲'},D16:{base,value:'秘密乙'}}}).output
  const data = JSON.stringify({ sheet, sheetName, changes: {
    D17: {base, value:base}, C8: {base, value:'異なる案'}, D16: {base, value:'別の案'}
  } })
  writeFileSync(source, changed)
  writeFileSync(config, data)
  for (const mode of ['structured','excel']) {
    const destination = join(folder.path, mode === 'excel' ? '出力.json' : '出力.xlsx')
    const result = spawnSync(process.execPath,[office('sync.mjs'),mode,source,config,destination],{ encoding:'utf8' })
    assert.equal(result.status, 1)
    assert.match(result.stderr,/C8 双方に変更.*D16 双方に変更/)
    assert.doesNotMatch(result.stderr,/秘密甲|秘密乙|異なる案|別の案/)
    assert.equal(existsSync(destination), false)
    assert.deepEqual(readFileSync(source), changed)
    assert.equal(readFileSync(config,'utf8'), data)
  }
})

test('A06 XMLの改行を正規化し、入力した復帰文字は文字参照で往復保持', () => {
  const input = modify(sheet, base, '行1\r\n行2\r行3')
  const value = '甲\r乙\r\n丙\n丁 & >'
  assert.equal(extract(input, sheet, ['C8']).C8,'行1\n行2\n行3')
  const { output } = update(input,{sheet,changes:{C8:{base:'行1\n行2\n行3', value}}})
  assert.match(xml(unpack(output), sheet), /甲&#13;乙&#13;/)
  assert.equal(extract(output, sheet, ['C8']).C8, value)
})

test('A06 未対応のExcel文字エスケープを同期済みの値として扱わない', () => {
  const input = modify(sheet, base, '_x0041_')
  assert.throws(() => extract(input, sheet, ['C8']), /読.*C8/)
  assert.throws(() => update(input, { sheet, changes: { C8: { base:'_x0041_',value:'上書き' } } }), /対象外セル/)
  assert.equal(extract(input, sheet, ['D16']).D16, base)
})

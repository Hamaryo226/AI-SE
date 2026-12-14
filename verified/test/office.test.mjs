import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { digest, unpack, pack, xml } from '../office/package.mjs'
import { extract, update, reconcile, slides } from '../office/documents.mjs'
import { preservationBooks } from '../office/preservation.mjs'

const path = name => fileURLToPath(new URL('../office/' + name, import.meta.url))
const read = name => readFileSync(path(name))
const artifact = name => read('examples/membership/' + name)
const plan = JSON.parse(read('impact.json'))
const sheet = plan.sheet
const book = read('templates/impact.xlsx')
const deck = read('templates/briefing.pptx')
const fields = JSON.parse(read('briefing.json'))

test('A06 変更したセル以外、書式、印刷設定、結合範囲、受入状況は維持する', () => {
  const source = unpack(book)
  const { output, report } = update(book, plan)
  const saved = unpack(output)
  assert.deepEqual(report.changed, ['D3','C8','D16','D17','B25','C25','D25'])
  assert.equal(extract(book, sheet, ['C8']).C8, '調整中')
  const result = extract(output, sheet, [...report.changed, 'E25'])
  assert.match(result.C8, /法人ごと.*旧8桁.*新12桁.*保留/)
  assert.equal(result.E25, '未承認')
  for (const [name, bytes] of source) if (name !== sheet) assert.deepEqual(saved.get(name), bytes)
  const normalize = parts => xml(parts, sheet).replace(
    /<x:c r="([A-Z]+\d+)" s="(\d+)" t="(?:str|inlineStr)">.*?<\/x:c>/g,
    (raw, ref, style) => report.changed.includes(ref) ? ref + '/' + style : raw)
  assert.equal(normalize(saved), normalize(source))
  assert.throws(() => update(output, plan), /競合/)
})

test('A06 空の共有文字列が先頭にあっても後続の索引を維持し、変更の競合を見逃さない', () => {
  const parts = unpack(book)
  const modified = xml(parts, sheet).replace('t="str"><x:v>調整中</x:v>', 't="s"><x:v>1</x:v>')
  parts.set(sheet, Buffer.from(modified))
  for (const empty of ['<x:si/>', '<x:si />', '<x:si></x:si>']) {
    const table = '<x:sst xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + empty +
      '<x:si><x:t>Excel変更</x:t></x:si><x:si><x:t>原本</x:t></x:si></x:sst>'
    parts.set('xl/sharedStrings.xml', Buffer.from(table))
    const input = pack(parts)
    assert.equal(extract(input, sheet, ['C8']).C8, 'Excel変更')
    assert.throws(() => update(input, { sheet, changes:{C8:{base:'原本',value:'別案'}} }), /競合/)
    const { output } = update(input, { sheet, changes:{C8:{base:'Excel変更',value:'別案'}} })
    assert.equal(extract(output, sheet, ['C8']).C8, '別案')
    assert.equal(xml(unpack(output), 'xl/sharedStrings.xml'), table)
  }
})

test('A06 結合範囲では左上だけを読み書きでき、結合外セルは編集可能', () => {
  const edit = (workbook, ref) => update(workbook, { sheet, changes:{[ref]:{base:'',value:'改訂'}} })
  for (const ref of ['D8', 'E8']) {
    assert.throws(() => edit(book, ref), /結合/)
    assert.throws(() => extract(book, sheet, [ref]), /結合/)
  }
  const parts = unpack(book)
  parts.set(sheet, Buffer.from(xml(parts, sheet).replace('ref="C8:E8"', 'ref="C8:AA9"')))
  const input = pack(parts)
  assert.throws(() => edit(input, 'C9'), /結合/)
  assert.throws(() => edit(input, 'E9'), /結合/)
  assert.equal(extract(edit(input, 'B9').output, sheet, ['B9']).B9, '改訂')
  assert.equal(extract(update(input, plan).output, sheet, ['C8']).C8, plan.changes.C8.value)
})

test('A06 保護、署名、CRC破損、未知セル、数式セルでは更新を中止する', () => {
  const parts = unpack(book)
  const original = xml(parts, sheet)
  parts.set(sheet, Buffer.from(original.replace('<x:mergeCells>', '<x:sheetProtection sheet="1"/><x:mergeCells>')))
  assert.throws(() => update(pack(parts), plan), /保護/)
  parts.set(sheet, Buffer.from(original.replace('<x:v>調整中', '<x:f>1+1</x:f><x:v>調整中')))
  assert.throws(() => update(pack(parts), plan), /対象外セル/)
  parts.set('_xmlsignatures/sig1.xml', Buffer.from(''))
  assert.throws(() => update(pack(parts), plan), /署名/)
  const corrupt = Buffer.from(book)
  corrupt[corrupt.readUInt32LE(corrupt.length - 6) + 16] ^= 1
  assert.throws(() => update(corrupt, plan), /破損/)
  assert.throws(() => update(book, { sheet, changes:{Z99:{base:'',value:'x'}} }), /対象外セル/)
})

test('A06 模擬VBAはバイト単位で保持し、明示した図形テキストと画像部品だけ差し替える', () => {
  const parts = unpack(preservationBooks().before)
  const vba = Buffer.from('inert fixture, no executable code')
  const shape = 'xl/drawings/drawing1.xml', image = 'xl/media/image1.png'
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGP4/x8AAwAB//wl3FEAAAAASUVORK5CYII='
  parts.set('xl/vbaProject.bin', vba)
  const incoming = pack(parts)
  const unchanged = unpack(update(incoming, plan).output)
  for (const key of [shape, image]) assert.deepEqual(unchanged.get(key), parts.get(key))
  const drawings = [{part:shape,before:digest(parts.get(shape)),originalText:'連携案　調整中',text:'更新 & $&'},
                    {part:image,before:digest(parts.get(image)),png}]
  const { output, report } = update(incoming, { ...plan, drawings })
  const saved = unpack(output)
  assert.deepEqual(saved.get('xl/vbaProject.bin'), vba)
  assert.equal(report.vbaSHA256, digest(vba))
  assert.match(xml(saved, shape), /更新 &amp; \$&amp;<\/a:t>/)
  assert.match(xml(saved, shape), /受入　未承認/)
  assert.equal(saved.get(image).toString('base64'), png)
  // Previous fixture had an invalid IDAT checksum and used to pass the header-only check.
  for (const bad of ['iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aJ8AAAAASUVORK5CYII=',
    'iVBORw0KGgo=', png + ' ', png.slice(0,-4)]) {
    assert.throws(() => update(incoming, { ...plan, drawings:[{...drawings[1],png:bad}] }), /PNG/)
  }
  assert.throws(() => update(incoming, { ...plan, drawings:[{ ...drawings[0],before:'bad' }] }), /版/)
})

test('A06 正本切替時の競合を保留し、既存ファイルを上書きしない', t => {
  assert.equal(reconcile('a','b','a','excel'),'b')
  assert.equal(reconcile('a','a','b','structured'),'b')
  const dir = mkdtempSync(join(tmpdir(), '法人 様式-'))
  t.after(() => rmSync(dir, { recursive:true,force:true }))
  const run = (...args) => spawnSync(process.execPath, [path('sync.mjs'), ...args], {encoding:'utf8'})
  const out = join(dir,'影響調査 書.xlsx')
  const args = ['structured',path('templates/impact.xlsx'), path('impact.json'), out]
  assert.equal(run(...args).status, 0)
  const repeated = run(...args)
  assert.notEqual(repeated.status, 0)
  assert.doesNotMatch(repeated.stderr,/法人 様式|影響調査 書/)
  assert.notEqual(run(...args,'--apply').status,0)
  const mapped = join(dir,'正本.json'), restored = join(dir,'結果.json')
  const state = {sheet,changes:{C8:{base:'調整中',value:'調整中'}}}
  writeFileSync(mapped, JSON.stringify(state))
  assert.equal(run('excel',out,mapped,restored).status, 0)
  assert.equal(JSON.parse(readFileSync(restored)).values.C8, plan.changes.C8.value)
  state.changes.C8.value = '別の案'
  writeFileSync(mapped, JSON.stringify(state))
  for (const mode of ['excel','structured']) {
    const target = join(dir, mode + (mode === 'excel' ? '.json' : '.xlsx'))
    assert.notEqual(run(mode,out,mapped,target).status, 0)
    assert.equal(existsSync(target), false)
  }
})

test('A06 3枚の本文・発表者ノートに未置換を残さず、マスターとテーマを維持する', () => {
  const source = unpack(deck)
  const result = unpack(slides(deck, fields))
  for (const [name, data] of source) {
    if (!/^ppt\/(slides|notesSlides)\/[^/]+\.xml$/.test(name)) assert.deepEqual(result.get(name), data)
  }
  for(let i=1;i<=3;i++) {
    assert.doesNotMatch(xml(result,'ppt/slides/slide'+i+'.xml'), /\{\{/)
    assert.match(xml(result,'ppt/notesSlides/notesSlide'+i+'.xml'), /影響調査表/)
  }
  assert.match(xml(result,'ppt/slides/slide2.xml'), /法人と新番号/)
  assert.throws(() => slides(deck, {}), /不足/)
})

test('A06 同梱の3形式と証跡の一致、出力の再現性を確認する', () => {
  const evidence = JSON.parse(artifact('report.json'))
  assert.equal(evidence.original, digest(book))
  assert.equal(evidence.saved, digest(artifact('impact.xlsx')))
  assert.equal(evidence.deckSHA256, digest(artifact('briefing.pptx')))
  assert.equal(evidence.pdfSHA256, digest(artifact('impact.pdf')))
  assert.equal(artifact('impact.pdf').subarray(0, 5).toString(), '%PDF-')
  // Deflate streams can depend on the zlib version, compare the actual parts.
  assert.deepEqual(unpack(artifact('impact.xlsx')), unpack(update(book, plan).output))
  assert.deepEqual(unpack(artifact('briefing.pptx')), unpack(slides(deck, fields)))
})

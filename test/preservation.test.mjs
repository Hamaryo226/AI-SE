import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { crc32, inflateSync } from 'node:zlib'
import { preservationBooks } from '../office/preservation.mjs'
import { digest, unpack, xml } from '../office/package.mjs'
import { extract } from '../office/documents.mjs'

const books = preservationBooks()
const archived = readFileSync(new URL('../evidence/preservation.json', import.meta.url))
const evidence = JSON.parse(archived)
const sheet = 'xl/worksheets/sheet1.xml'
const drawing = 'xl/drawings/drawing1.xml'
const picture = 'xl/media/image1.png'
const fixed = 'xl/media/image2.png'

function checkPNG(bytes) {
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  let pos = 8
  const data = {}
  for (const name of ['IHDR', 'IDAT', 'IEND']) {
    const end = pos + 8 + bytes.readUInt32BE(pos)
    assert.equal(bytes.toString('ascii', pos + 4, pos + 8), name)
    assert.equal(crc32(bytes.subarray(pos + 4, end)), bytes.readUInt32BE(end))
    data[name] = bytes.subarray(pos + 8, end)
    pos = end + 4
  }
  assert.equal(pos, bytes.length)
  assert.equal(data.IEND.length, 0)
  assert.equal(data.IHDR.toString('hex'), '00000030000000300802000000')
  const raw = inflateSync(data.IDAT)
  assert.equal(raw.length, 48 * 145)
  for (let y = 0; y < 48; y++) assert.equal(raw[145 * y], 0)
  return digest(raw)
}

test('A06 シートから図形・画像2点へ関係がつながり、各PNGのCRCと全走査線を復号できる', () => {
  const images = []
  for (const book of Object.values(books)) {
    const parts = unpack(book)
    assert.equal(parts.size, 13)
    assert.ok(!parts.has('xl/vbaProject.bin'))
    const types = xml(parts, '[Content_Types].xml')
    assert.match(types, /Extension="png" ContentType="image\/png"/)
    assert.match(types, /PartName="\/xl\/drawings\/drawing1.xml" ContentType="application\/vnd.openxmlformats-officedocument.drawing\+xml"/)
    assert.match(xml(parts, sheet), /<x:drawing [^>]+r:id="rId1"/)
    assert.match(xml(parts, 'xl/worksheets/_rels/sheet1.xml.rels'),
      /Id="rId1" Type="[^"]+\/drawing" Target="\.\.\/drawings\/drawing1.xml"/)
    const shapes = xml(parts, drawing)
    assert.equal(shapes.match(/<xdr:sp>/g).length, 2)
    assert.equal(shapes.match(/<xdr:pic>/g).length, 2)
    assert.deepEqual([...shapes.matchAll(/r:embed="([^"]+)"/g)].map(m => m[1]), ['rId1', 'rId2'])
    const links = xml(parts, 'xl/drawings/_rels/drawing1.xml.rels')
    assert.deepEqual([...links.matchAll(/Id="(.*?)" Type="[^"]+\/image" Target="(.*?)"/g)].map(m => m.slice(1)),
      [['rId1', '../media/image1.png'], ['rId2', '../media/image2.png']])
    images.push([checkPNG(parts.get(picture)), checkPNG(parts.get(fixed))])
  }
  assert.deepEqual(images[0], images[1])
  assert.equal(images[0][1], images[2][1])
  assert.equal(new Set(images.flat()).size, 3)
})

test('A06 更新経路で業務仕様と改訂履歴が一致し、承認欄・式・結合範囲・印刷範囲が維持される', () => {
  const { changes } = JSON.parse(readFileSync(new URL('../office/impact.json', import.meta.url)))
  for (const [name, book] of Object.entries(books)) {
    const parts = unpack(book)
    const values = extract(book, sheet, [...Object.keys(changes), 'B24', 'E25'])
    for (const [ref, entry] of Object.entries(changes)) assert.equal(values[ref], entry[name === 'before' ? 'base' : 'value'])
    assert.equal(values.B24, '0.1')
    assert.equal(values.E25, '未承認')
    assert.match(xml(parts, sheet), /<x:f>COUNTA\(B13:B19\)<\/x:f><x:v>7<\/x:v>/)
    assert.match(xml(parts, sheet), /mergeCell ref="C8:E8"/)
    assert.match(xml(parts, 'xl/workbook.xml'), /_xlnm.Print_Area[^>]*>影響調査表!\$A\$1:\$E\$27</)
    const labels = [...xml(parts, drawing).matchAll(/<a:t>(.*?)<\/a:t>/g)].map(m => m[1])
    assert.deepEqual(labels, [name === 'drawings' ? '連携案　改訂済' : '連携案　調整中', '受入　未承認'])
  }
  assert.ok(unpack(books.drawings).get(sheet).equals(unpack(books.cells).get(sheet)))
})

test('A06 記録と再実行が一致し、全経路で誤変更を検出、署名・保護の更新を停止する', () => {
  const file = fileURLToPath(new URL('../tools/preservation.mjs', import.meta.url))
  assert.ok(execFileSync(process.execPath, [file]).equals(archived))
  assert.deepEqual(evidence.books.map(b => b.kind), ['xlsx', 'xlsm-inert'])
  assert.equal(evidence.books[0].original, digest(books.before))
  assert.deepEqual(evidence.acceptance, { A06: 'pending', realVBA: 'untested', microsoftOffice: 'untested', human: 'pending' })
  for (const b of evidence.books) {
    const inert = b.kind === 'xlsm-inert'
    assert.equal(Object.keys(b.extracted).length, 13)
    assert.match(b.extracted.C7, /8桁.*切り詰めてはならない/)
    assert.deepEqual(b.cases.map(c => c.mode), ['cells', 'drawings'])
    assert.deepEqual(b.blocked.map(item => item.reason), ['sheet-protection', 'workbook-protection', 'signature',
      ...inert ? ['vba-signature'] : []])
    for (const c of b.cases) {
      assert.deepEqual(c.changed, ['D3', 'C8', 'D16', 'D17', 'B25', 'C25', 'D25'])
      assert.equal(c.preservedCells, 120)
      assert.deepEqual(c.changedParts, c.mode === 'cells' ? [sheet] : [sheet, drawing, picture])
      assert.equal(new Set(c.detected).size, inert ? 23 : 22)
      if (inert) {
        assert.ok(c.detected.includes('vba'))
        assert.equal(c.vbaSHA256.before, digest(Buffer.from('A06 inert bytes. No VBA code or executable project.')))
        assert.equal(c.vbaSHA256.before, c.vbaSHA256.after)
      } else {
        assert.equal(c.vbaSHA256, null)
        assert.equal(c.saved, digest(books[c.mode]))
      }
    }
  }
})

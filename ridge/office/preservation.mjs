// A06 fixtures for the reviewed impact template only. Never accept arbitrary workbooks here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'
import { digest, pack, unpack, xml } from './package.mjs'
import { synchronize } from './synchronization.mjs'

const read = path => readFileSync(new URL(path, import.meta.url))
const template = read('templates/impact.xlsx')
assert.equal(digest(template), '0f155077f8ca69c96cc191a38c242a4ad98cb4e7133875f33b6f8ed6ddaf5ed3')
const planBytes = read('impact.json')
assert.equal(digest(planBytes), 'b813d4515e3e01f4e0053b6867778415ecf6693d8a0d33237288f772c89ce792')
const plan = JSON.parse(planBytes)
const { sheet, changes } = plan
const sheetName = '影響調査表'
const drawing = 'xl/drawings/drawing1.xml'
const image = 'xl/media/image1.png'
const fixedImage = 'xl/media/image2.png'
const vba = 'xl/vbaProject.bin'
const drawingLinks = 'xl/drawings/_rels/drawing1.xml.rels'
const sheetLinks = 'xl/worksheets/_rels/sheet1.xml.rels'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const relationships = body => Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + body + '</Relationships>')
const originalText = '連携案　調整中'
const text = '連携案　改訂済'

function replace(parts, path, old, value) {
  const source = xml(parts, path)
  assert.ok(source.includes(old), path)
  parts.set(path, Buffer.from(source.replace(old, () => value)))
}

// RGB status marks, with 1, 2 or 3 white bars inside a circle. No external image files.
function mark(bars) {
  function chunk(name, data) {
    const body = Buffer.concat([Buffer.from(name), data])
    const bytes = Buffer.alloc(body.length + 8)
    bytes.writeUInt32BE(data.length)
    body.copy(bytes, 4)
    bytes.writeUInt32BE(crc32(body), body.length + 4)
    return bytes
  }
  const rgb = [0, 0x976400, 0x006a68, 0x486176][bars]
  const header = Buffer.alloc(13)
  header.writeUInt32BE(48)
  header.writeUInt32BE(48, 4)
  header.set([8, 2], 8)
  const rows = Buffer.alloc(48 * 145)
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
    const outside = (x - 23.5) ** 2 + (y - 23.5) ** 2 > 23 ** 2
    const offset = y - (26 - bars * 4)
    const line = x >= 13 && x < 35 && offset >= 0 && offset < bars * 8 && offset % 8 < 4
    rows.writeUIntBE(outside || line ? 0xffffff : rgb, y * 145 + 1 + x * 3, 3)
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, {level: 0})), chunk('IEND', Buffer.alloc(0))])
}

function badge(col, id, label) {
  function anchor(x, width, object) {
    return `<xdr:oneCellAnchor><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${x * 9525}</xdr:colOff>` +
      `<xdr:row>26</xdr:row><xdr:rowOff>76200</xdr:rowOff></xdr:from>` +
      `<xdr:ext cx="${width * 9525}" cy="228600"/>${object}<xdr:clientData/></xdr:oneCellAnchor>`
  }
  const geometry = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
  return anchor(8, 24, `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="記号${id}"/><xdr:cNvPicPr/></xdr:nvPicPr>` +
    `<xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
    `<xdr:spPr>${geometry}</xdr:spPr></xdr:pic>`) +
    anchor(40, 160, `<xdr:sp><xdr:nvSpPr><xdr:cNvPr id="${id + 2}" name="状態${id}"/><xdr:cNvSpPr/></xdr:nvSpPr>` +
    `<xdr:spPr>${geometry}<a:solidFill><a:srgbClr val="EDF3F6"/></a:solidFill><a:ln><a:noFill/></a:ln></xdr:spPr>` +
    '<xdr:txBody><a:bodyPr anchor="ctr" tIns="0" bIns="0"/><a:p><a:pPr algn="ctr"/><a:r>' +
    '<a:rPr lang="ja-JP" sz="1000"><a:solidFill><a:srgbClr val="233B50"/></a:solidFill><a:ea typeface="Hiragino Sans"/></a:rPr>' +
    `<a:t>${label}</a:t></a:r></a:p></xdr:txBody></xdr:sp>`)
}

function fixture(inert) {
  const parts = unpack(template)
  replace(parts, 'xl/workbook.xml', '</x:sheets>', '</x:sheets><x:definedNames>' +
    '<x:definedName name="_xlnm.Print_Area" localSheetId="0">影響調査表!$A$1:$E$27</x:definedName></x:definedNames>')
  replace(parts, sheet, '</x:sheetData>', '<x:row r="27" ht="30" customHeight="1">' +
    '<x:c r="B27" s="15" t="str"><x:v>対象項目数</x:v></x:c>' +
    '<x:c r="C27" s="15"><x:f>COUNTA(B13:B19)</x:f><x:v>7</x:v></x:c></x:row></x:sheetData>')
  replace(parts, sheet, '</x:worksheet>', `<x:drawing xmlns:r="${rel}" r:id="rId1"/></x:worksheet>`)
  parts.set(sheetLinks, relationships(`<Relationship Id="rId1" Type="${rel}/drawing" Target="../drawings/drawing1.xml"/>`))
  parts.set(drawing, Buffer.from('<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" ' +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${rel}">` +
    badge(3, 1, originalText) + badge(4, 2, '受入　未承認') + '</xdr:wsDr>'))
  parts.set(drawingLinks, relationships([1, 2].map(id =>
    `<Relationship Id="rId${id}" Type="${rel}/image" Target="../media/image${id}.png"/>`).join('')))
  parts.set(image, mark(1))
  parts.set(fixedImage, mark(3))
  replace(parts, '[Content_Types].xml', '</Types>', '<Default Extension="png" ContentType="image/png"/>' +
    `<Override PartName="/${drawing}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`)
  if (inert) {
    parts.set(vba, Buffer.from('A06 inert bytes. No VBA code or executable project.'))
    replace(parts, '[Content_Types].xml', '</Types>',
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/>' +
      '<Override PartName="/xl/vbaProject.bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>')
    replace(parts, 'xl/_rels/workbook.xml.rels', '</Relationships>',
      '<Relationship Id="rIdVBA" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>')
  }
  return pack(parts)
}

function updatePlan(before, withDrawing) {
  const parts = unpack(before)
  const drawings = withDrawing ? [
    { part: drawing, before: digest(parts.get(drawing)), originalText, text },
    { part: image, before: digest(parts.get(image)), png: mark(2).toString('base64') }
  ] : []
  return { sheet, sheetName, originalSHA256: digest(before), changes: structuredClone(changes), drawings }
}

function revise(before, withDrawing) {
  return synchronize('structured', before, JSON.stringify(updatePlan(before, withDrawing)))
}

export function xlsxInputs() {
  const before = fixture(false)
  return {before,cells:updatePlan(before,false),media:updatePlan(before,true)}
}

// Only real .xlsx fixtures leave this module as workbooks.
export function preservationBooks() {
  const before = fixture(false)
  return { before, cells: revise(Buffer.from(before), false).output, drawings: revise(Buffer.from(before), true).output }
}

const styles = { D3: 5, C8: 10, D16: 10, D17: 10, B25: 2, C25: 2, D25: 2 }
const refs = Object.keys(styles)
const known = {
  C7: '外部連携先が受け付ける会員番号は8桁。12桁の番号を切り詰めてはならない。',
  C16: '連携先の受入欄は8桁', E16: '別会員への誤送信が発生しない。',
  E17: '送信数と保留数の合計が対象数に等しい。', B24: '0.1', E25: '未承認'
}

function extractOriginal(before) {
  const expected = { ...known, ...Object.fromEntries(refs.map(ref => [ref, changes[ref].base])) }
  const fields = Object.fromEntries(Object.entries(expected).map(([key, base]) => [key, { base, value: base }]))
  const { output } = synchronize('excel', Buffer.from(before),
    JSON.stringify({ sheet, sheetName, originalSHA256: digest(before), changes: fields }))
  const { values } = JSON.parse(output)
  assert.deepEqual(values, expected)
  return values
}

// Reverse *only* the exact expected transitions, then compare every decompressed byte.
// The updater's reported list is never used as an allowlist.
function verify(source, saved, withDrawing) {
  assert.deepEqual([...saved.keys()].sort(), [...source.keys()].sort(), '部品一覧')
  const changedParts = [...source.keys()].filter(key => !source.get(key).equals(saved.get(key)))
  const normalized = new Map(saved)
  // XML decoding strips a leading BOM. Do not allow it to hide a byte change.
  for (const key of [sheet, drawing]) assert.ok(saved.get(key).equals(Buffer.from(xml(saved, key))), key)
  for (const [ref, style] of Object.entries(styles)) {
    const { base, value } = changes[ref]
    const start = `<x:c r="${ref}" s="${style}"`
    replace(normalized, sheet,
      start + ` t="inlineStr"><x:is><x:t xml:space="preserve">${value}</x:t></x:is></x:c>`,
      start + ` t="str"><x:v>${base}</x:v></x:c>`)
  }
  if (withDrawing) {
    replace(normalized, drawing, '<a:t>' + text + '</a:t>', '<a:t>' + originalText + '</a:t>')
    assert.ok(saved.get(image).equals(mark(2)), image)
    normalized.set(image, source.get(image))
  }
  for (const [key, bytes] of source) assert.ok(bytes.equals(normalized.get(key)), key)
  assert.deepEqual(changedParts, withDrawing ? [sheet, drawing, image] : [sheet])
  return changedParts
}

function challenge(source, saved, withDrawing) {
  const detected = []
  function probe(name, path, alter) {
    const copy = new Map(saved)
    alter(copy)
    assert.throws(() => verify(source, copy, withDrawing), err => err.message.startsWith(path), name)
    detected.push(name)
  }
  for (const [name, path, from, to] of [
    ['specification', sheet, '切り詰めてはならない', '切り詰める'],
    ['previous-revision', sheet, '初版', '改変'],
    ['approval', sheet, '未承認', '承認済'],
    ['target-value', sheet, '実証用の送信条件を反映', '別の文言'],
    ['target-style', sheet, 'r="C8" s="10"', 'r="C8" s="2"'],
    ['formula', sheet, 'COUNTA(B13:B19)', 'COUNTA(B13:B18)'],
    ['cached-result', sheet, '<x:v>7</x:v>', '<x:v>6</x:v>'],
    ['border', 'xl/styles.xml', 'style="thin"', 'style="thick"'],
    ['font', 'xl/styles.xml', 'Hiragino Sans', 'Arial'],
    ['merge', sheet, 'C8:E8', 'C8:D8'],
    ['page-setup', sheet, 'landscape', 'portrait'],
    ['margins', sheet, 'left="0.25"', 'left="1"'],
    ['print-area', 'xl/workbook.xml', '$E$27', '$E$25'],
    ['drawing-link', sheetLinks, 'drawing1.xml', 'drawing9.xml'],
    ['image-link', drawingLinks, 'image1.png', 'image2.png'],
    ['fixed-shape', drawing, '受入　未承認', '受入　承認済'],
    ['shape-label', drawing, withDrawing ? text : originalText, '別の図形'],
    ['position', drawing, '<xdr:row>26', '<xdr:row>25']
  ]) probe(name, path, copy => replace(copy, path, from, to))
  probe('fixed-image', fixedImage, copy => copy.set(fixedImage, mark(1)))
  probe('image', image, copy => copy.set(image, mark(3)))
  probe('missing-part', '部品一覧', copy => copy.delete('xl/theme/theme1.xml'))
  probe('added-part', '部品一覧', copy => copy.set('xl/media/image3.png', mark(2)))
  if (source.has(vba)) probe('vba', vba, copy => copy.set(vba, Buffer.from('altered')))
  return detected
}

function checkStops(source) {
  const blocked = []
  function stop(reason, expected, change) {
    const copy = new Map(source)
    change(copy)
    const input = pack(copy)
    const original = digest(input)
    assert.throws(() => revise(input, true), err => {
      assert.match(err.message, expected)
      blocked.push({ reason, message: err.message })
      return true
    })
    assert.equal(digest(input), original)
  }
  stop('sheet-protection', /保護/, copy => replace(copy, sheet, '<x:mergeCells>',
    '<x:sheetProtection sheet="1"/><x:mergeCells>'))
  stop('workbook-protection', /保護/, copy => replace(copy, 'xl/workbook.xml', '<x:sheets>',
    '<x:workbookProtection lockStructure="1"/><x:sheets>'))
  stop('signature', /署名/, copy => copy.set('_xmlsignatures/sig1.xml', Buffer.from('<Signature/>')))
  if (source.has(vba)) stop('vba-signature', /署名/, copy =>
    copy.set('xl/vbaProjectSignature.bin', Buffer.from('inert signature marker')))
  return blocked
}

function inspectBook(inert) {
  const before = fixture(inert)
  const source = unpack(before)
  const original = digest(before)
  const extracted = extractOriginal(before)
  const cellCount = [...xml(source, sheet).matchAll(/<x:c r="/g)].length
  assert.equal(cellCount, 127)
  const cases = [false, true].map(withDrawing => {
    const input = Buffer.from(before)
    const { output, report } = revise(input, withDrawing)
    assert.ok(input.equals(before))
    const saved = unpack(output)
    const changedParts = verify(source, saved, withDrawing)
    assert.equal(report.original, original)
    assert.equal(report.saved, digest(output))
    assert.deepEqual(report.changed, refs)
    assert.deepEqual(report.drawings, changedParts.slice(1))
    const vbaSHA256 = inert ? { before: digest(source.get(vba)), after: digest(saved.get(vba)) } : null
    assert.equal(report.vbaSHA256, vbaSHA256?.before ?? null)
    if (inert) assert.equal(vbaSHA256.before, vbaSHA256.after)
    return { mode: withDrawing ? 'drawings' : 'cells', saved: report.saved, changed: report.changed,
      changedParts, preservedCells: cellCount - refs.length, vbaSHA256,
      detected: challenge(source, saved, withDrawing) }
  })
  const blocked = checkStops(source)
  assert.equal(digest(before), original)
  return { kind: inert ? 'xlsm-inert' : 'xlsx', original, parts: source.size, extracted, cases, blocked }
}

export function preservation() {
  return { release: '0.14.0', scope: 'synthetic-only', templateSHA256: digest(template),
    books: [inspectBook(false), inspectBook(true)],
    acceptance: { A06: 'pending', realVBA: 'untested', microsoftOffice: 'untested', human: 'pending' } }
}

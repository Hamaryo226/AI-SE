import { digest, escape, pack, unescape, unpack, xml } from './package.mjs'
import { decodePng } from './png.mjs'
import { sharedTable, verifyDrawingTargets } from './relationships.mjs'

function inspect(input) {
  const parts = unpack(input)
  for (const name of parts.keys()) {
    if (/signature|_xmlsignatures/i.test(name)) throw new Error('署名付きファイルを更新できません')
    if (/\.(?:xml|rels)$/i.test(name)) {
      const content = xml(parts, name)
      if (/<(?:[\w.-]+:)?(?:sheetProtection|workbookProtection|fileSharing|protectedRanges)\b|digital-signature|vbaProjectSignature/i.test(content)) {
        throw new Error('署名または保護を検出しました')
      }
    }
  }
  return parts
}

function position(ref) {
  const match = /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(ref)
  if (!match) throw new Error('セル参照を特定できません ' + ref)
  const col = [...match[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)
  const row = Number(match[2])
  if (col > 16384 || row > 1048576) throw new Error('セル参照が範囲外です')
  return { col, row }
}

function mergedRanges(source) {
  const ranges = []
  for (const [tag] of source.matchAll(/<(?:[\w.-]+:)?mergeCell\b[^>]*>/g)) {
    const range = tag.match(/\sref\s*=\s*(['"])([A-Z]+\d+):([A-Z]+\d+)\1/)
    if (!range) throw new Error('結合範囲を特定できません')
    const start = position(range[2]), end = position(range[3])
    if (end.col < start.col || end.row < start.row) throw new Error('結合範囲が不正です')
    ranges.push({ start, end, anchor: range[2] })
  }
  return ranges
}

function cellText(raw) {
  // XML parsers normalise literal CR and CRLF before resolving character references.
  const value = unescape(raw.replace(/\r\n?/g, '\n'))
  // Excel's _xHHHH_ escapes are outside this limited reader. Never treat the
  // encoded form as a common value when deciding if it is safe to overwrite.
  if (/_x[0-9A-F]{4}_/i.test(value) || !value.isWellFormed()) return undefined
  return value
}

// Deliberately narrow SpreadsheetML subset. Neither formulas nor VBA are evaluated.
function parseSheet(parts, file) {
  if (!/^xl\/worksheets\/sheet[1-9]\d*\.xml$/.test(file)) throw new Error('対象シートが不正です')
  const source = xml(parts, file)
  const ranges = mergedRanges(source)
  let shared
  const cells = new Map()
  for (const [raw, prefix, attrs, body = ''] of source.matchAll(/<(x:|)c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1c>)/g)) {
    const ref = attrs.match(/\sr="([A-Z]{1,3}[1-9]\d*)"/)?.[1]
    if (!ref || cells.has(ref)) throw new Error('セル参照を特定できません')
    const type = attrs.match(/\st="(\w+)"/)?.[1]
    let value
    const text = body.match(/^<(?:x:)?v>([^<]*)<\/(?:x:)?v>$/)?.[1]
    if (type === 'str' && text !== undefined) value = cellText(text)
    if (!body && !type) value = ''
    if (type === 's' || type === 'inlineStr') {
      if (type === 's') shared ??= sharedTable(parts)
      const run = type === 's' && /^\d+$/.test(text) ? shared[Number(text)]
        : body.match(/^<(?:x:)?is>([\s\S]*)<\/(?:x:)?is>$/)?.[1]
      const literal = run?.match(/^<(?:x:)?t(?: xml:space="preserve")?>([^<]*)<\/(?:x:)?t>$/)?.[1]
      if (literal !== undefined) value = cellText(literal)
    }
    cells.set(ref, { raw, prefix, attrs, value })
  }
  function cellAt(ref) {
    const { row, col } = position(ref)
    for (const { start, end, anchor } of ranges) {
      if (ref !== anchor && row >= start.row && row <= end.row && col >= start.col && col <= end.col) {
        throw new Error(ref + ' は結合セルです。左上の ' + anchor + ' を指定してください')
      }
    }
    return cells.get(ref)
  }
  return { source, cellAt }
}

export function extract(input, file, addresses) {
  const { cellAt } = parseSheet(unpack(input), file)
  return Object.fromEntries(addresses.map(ref => {
    const value = cellAt(ref)?.value
    if (value === undefined) throw new Error('指定した文字列セルを読み取れません ' + ref)
    return [ref, value]
  }))
}

// base is the last common snapshot, not the current workbook content.
export function reconcile(base, excel, structured, authority) {
  if (!['excel', 'structured'].includes(authority)) throw new Error('正本を指定してください')
  if (excel === structured) return excel
  if (excel !== base && structured !== base) throw new Error('双方に変更があります')
  if (authority === 'excel' && structured === base) return excel
  if (authority === 'structured' && excel === base) return structured
  throw new Error('正本以外に変更があります')
}

function updateDrawing(parts, change) {
  const { part, before, text, png } = change
  const previous = parts.get(part)
  if (!previous || digest(previous) !== before) throw new Error('図形・画像の版が一致しません')
  if (/^xl\/media\/image\d+\.png$/.test(part) && typeof png === 'string') {
    if (png.length > 5592408) throw new Error('PNGの容量を確認してください')
    const bytes = Buffer.from(png, 'base64')
    if (bytes.toString('base64') !== png) throw new Error('PNGのBase64を確認してください')
    decodePng(bytes)
    parts.set(part, bytes)
  } else if (/^xl\/drawings\/drawing\d+\.xml$/.test(part) && typeof text === 'string') {
    const source = xml(parts, part)
    const matches = [...source.matchAll(/<a:t>([^<]*)<\/a:t>/g)].filter(m => unescape(m[1]) === change.originalText)
    if (matches.length !== 1) throw new Error('図形内の文字列を特定できません')
    parts.set(part, Buffer.from(source.replace(matches[0][0], () => '<a:t>' + escape(text) + '</a:t>')))
  } else throw new Error('対象外の部品です')
}

export function update(input, { sheet, changes, drawings = [] }) {
  const parts = inspect(input)
  const { source, cellAt } = parseSheet(parts, sheet)
  const vba = parts.get('xl/vbaProject.bin')
  let result = source
  const changed = []
  for (const [ref, { base, value }] of Object.entries(changes)) {
    const cell = cellAt(ref)
    if (!cell || cell.value === undefined) throw new Error('対象外セル ' + ref)
    if (typeof base !== 'string' || cell.value !== base) throw new Error('更新競合 ' + ref)
    if (value === base) continue
    const p = cell.prefix
    const attrs = cell.attrs.replace(/\st="\w+"/, '')
    const encoded = escape(value).replaceAll('\r', '&#13;')
    const inline = '<' + p + 'is><' + p + 't xml:space="preserve">' + encoded + '</' + p + 't></' + p + 'is>'
    result = result.replace(cell.raw, () => '<' + p + 'c' + attrs + ' t="inlineStr">' + inline + '</' + p + 'c>')
    changed.push(ref)
  }
  if (changed.length) parts.set(sheet, Buffer.from(result))
  verifyDrawingTargets(parts, sheet, drawings)
  for (const change of drawings) updateDrawing(parts, change)
  const output = pack(parts)
  const saved = unpack(output)
  if (vba && !vba.equals(saved.get('xl/vbaProject.bin'))) throw new Error('VBA不一致')
  const actual = extract(output, sheet, changed)
  for (const ref of changed) if (actual[ref] !== changes[ref].value) throw new Error('再読込失敗 ' + ref)
  return { output, report: {
    original: digest(input), saved: digest(output), sheet, changed,
    drawings: drawings.map(d => d.part), vbaSHA256: vba ? digest(vba) : null
  } }
}

export function slides(input, fields) {
  const parts = inspect(input)
  const expected = new Set(Object.keys(fields))
  for (const path of parts.keys()) {
    if (!/^ppt\/(?:slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(path)) continue
    const source = xml(parts, path)
    const result = source.replace(/<a:t>\{\{([a-zA-Z0-9_]+)\}\}<\/a:t>/g, (_, key) => {
      if (!Object.hasOwn(fields, key) || !fields[key]) throw new Error('不足している項目 ' + key)
      expected.delete(key)
      return '<a:t>' + escape(fields[key]) + '</a:t>'
    })
    if (result.includes('{{')) throw new Error('未対応の置換形式です')
    parts.set(path, Buffer.from(result))
  }
  if (expected.size) throw new Error('テンプレートに存在しない項目があります')
  return pack(parts)
}

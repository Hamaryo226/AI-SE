// Whole-plan checks used by sync.mjs before creating a destination file.
import { parseJson } from '../src/policy.mjs'
import { extract, reconcile, update } from './documents.mjs'
import { digest, unpack, xml } from './package.mjs'
import { attributes, relationships } from './relationships.mjs'

function fields(item, allowed) {
  if (!item || typeof item !== 'object' || Array.isArray(item) ||
      Object.keys(item).some(name => !allowed.includes(name))) {
    throw new Error('同期計画の形式または項目が不正です')
  }
}

function verifyBinding(original, sheet, expected) {
  if (typeof expected !== 'string' || !expected.trim()) throw new Error('シート名を指定してください')
  const parts = unpack(original)
  const book = xml(parts, 'xl/workbook.xml')
  const sheets = [...book.matchAll(/<(?:[\w.-]+:)?sheet(?=[\s/>])[^>]*>/g)].map(m => attributes(m[0]))
  let refs
  try { refs = relationships(parts, 'xl/_rels/workbook.xml.rels') }
  catch { throw Error('シート名の対応定義が不正です') }
  const names = sheets.filter(s => s.name === expected)
  const id = names[0]?.['r:id']
  const target = refs.filter(r => r.Id === id)
  const paths = [sheet.slice(3), '/' + sheet]
  const link = target[0]
  if (names.length !== 1 || !id || sheets.filter(s => s['r:id'] === id).length !== 1 ||
      target.length !== 1 || !paths.includes(link.Target) ||
      refs.filter(r => paths.includes(r.Target)).length !== 1 ||
      !['Internal', undefined].includes(link.TargetMode) ||
      link.Type !== 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet') {
    throw new Error('指定したシート名とブック内の対象部品が一致しません')
  }
}

// The optional common workbook is the last agreed snapshot, before either side edited it.
export function comparePlan(authority, original, planBytes, common) {
  if (!['excel', 'structured'].includes(authority)) throw new Error('正本を指定してください')
  let plan
  try {
    plan = parseJson(planBytes)
  } catch (err) {
    // JSON.parse may quote the input in its diagnostic.
    throw new Error(err.message.includes('重複項目') ? '同期計画に重複項目があります' : '同期計画のJSONまたはUTF-8が不正です')
  }
  fields(plan, ['sheet', 'changes', 'drawings', 'sheetName', 'originalSHA256'])
  const { sheet, changes, drawings = [], sheetName, originalSHA256 } = plan
  if (typeof sheet !== 'string' || !changes || typeof changes !== 'object' ||
      Array.isArray(changes) || !Array.isArray(drawings)) throw new Error('同期計画の形式が不正です')
  if (originalSHA256 !== undefined && originalSHA256 !== digest(original)) throw new Error('入力ブックの版が一致しません')
  if (sheetName !== undefined) verifyBinding(original, sheet, sheetName)
  if (authority === 'excel' && drawings.length) throw new Error('図形・画像の逆変換は未対応です')
  const refs = Object.keys(changes)
  if (!refs.length && !drawings.length) throw new Error('対象項目がありません')
  if (refs.some(ref => !/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(ref))) throw new Error('同期計画のセル参照が不正です')
  for (const item of drawings) {
    fields(item, item?.png === undefined ? ['part','before','originalText','text'] : ['part','before','png'])
  }
  const cells = extract(original, sheet, refs)
  if (common !== undefined) {
    if (drawings.length) throw new Error('前回版との照合は文字列セルのみです')
    verifyBinding(common, sheet, sheetName)
    const snapshot = extract(common, sheet, refs)
    if (refs.some(ref => snapshot[ref] !== changes[ref]?.base)) throw new Error('前回同期版と計画の基準値が一致しません')
  }
  const values = {}
  const conflicts = []
  for (const ref of refs) {
    fields(changes[ref], ['base', 'value'])
    const { base, value } = changes[ref]
    if (typeof base !== 'string' || typeof value !== 'string' ||
        !base.isWellFormed() || !value.isWellFormed()) throw new Error('文字列のみに対応します')
    try {
      values[ref] = reconcile(base, cells[ref], value, authority)
    } catch (err) {
      conflicts.push({ ref, reason: err.message })
    }
  }
  return { sheet, sheetName, refs, changes, cells, values, conflicts, drawings }
}

export function synchronize(authority, original, planBytes) {
  const { sheet, refs, cells, values, conflicts, drawings } = comparePlan(authority, original, planBytes)
  if (conflicts.length) throw new Error('同期保留 ' + conflicts.map(c => c.ref + ' ' + c.reason).join('、'))
  if (authority === 'excel') {
    const output = Buffer.from(JSON.stringify({ sheet, values }, null, 2) + '\n')
    return { output, report: { original: digest(original), saved: digest(output), refs } }
  }
  const reconciled = Object.fromEntries(refs.map(key => [key, { base: cells[key], value: values[key] }]))
  return update(original, { sheet, changes: reconciled, drawings })
}

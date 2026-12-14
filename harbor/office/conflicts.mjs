// Compare three immutable inputs. A report can be replayed only against those exact inputs.
import { writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { controlBytes } from '../src/policy.mjs'
import { digest } from './package.mjs'
import { comparePlan, synchronize } from './synchronization.mjs'

const json = data => Buffer.from(JSON.stringify(data, null, 2) + '\n')
const suffix = path => extname(path).toLowerCase()
const limit = 64 * 1024 * 1024

function review(authority, base, excel, structured) {
  const plan = comparePlan(authority, excel, structured, base)
  const { refs, cells, changes, conflicts } = plan
  const report = {
    authority, status: conflicts.length ? 'hold' : 'ready',
    sha256: { base: digest(base), excel: digest(excel), structured: digest(structured) },
    changed: {
      excel: refs.filter(ref => cells[ref] !== changes[ref].base),
      structured: refs.filter(ref => changes[ref].value !== changes[ref].base)
    },
    conflicts: { both: [], nonAuthority: [] }
  }
  for (const { ref } of conflicts) {
    const { base, value } = changes[ref]
    const kind = cells[ref] !== base && value !== base ? 'both' : 'nonAuthority'
    report.conflicts[kind].push(ref)
  }
  return { plan, report }
}

// A previously disputed field must now agree, even if the remaining single change
// would ordinarily be allowed. The other mapped fields must remain untouched.
function verifyResolution(before, after) {
  if (!before.conflicts.length) throw new Error('再照合には保留中の報告が必要です')
  if (before.sheet !== after.sheet || before.sheetName !== after.sheetName ||
      before.refs.length !== after.refs.length || before.refs.some(ref => !Object.hasOwn(after.changes, ref))) {
    throw new Error('対象シートまたは対象セルの範囲が変わりました')
  }
  const disputed = new Set(before.conflicts.map(c => c.ref))
  for (const ref of before.refs) {
    if (disputed.has(ref)) {
      if (after.cells[ref] !== after.changes[ref].value) throw new Error('両案が未一致です ' + ref)
    } else if (before.cells[ref] !== after.cells[ref] || before.changes[ref].value !== after.changes[ref].value) {
      throw new Error('保留箇所以外に変更があります ' + ref)
    }
  }
}

export function runConflictCommand(args) {
  const [action, authority, basePath, excelPath, planPath, prior, revisedExcel, revisedPlan] = args
  if (args.some(path => /^[\\/]{2}/.test(path)) || !['check', 'recheck', 'apply'].includes(action) ||
      args.length !== { check: 6, recheck: 9, apply: 7 }[action]) {
    throw new Error('check|recheck|apply 正本 基準ブック 編集ブック 計画.json [前回報告.json [再提出ブック 再提出計画.json]] 新規出力先')
  }
  const target = args.at(-1)
  const extension = suffix(excelPath)
  const expected = action === 'apply' && authority === 'structured' ? extension : '.json'
  if (!['.xlsx', '.xlsm'].includes(extension) || suffix(basePath) !== extension || suffix(planPath) !== '.json' ||
      suffix(target) !== expected || (action !== 'check' && suffix(prior) !== '.json') ||
      (action === 'recheck' && (suffix(revisedExcel) !== extension || suffix(revisedPlan) !== '.json'))) {
    throw new Error('入出力拡張子を確認してください')
  }

  const inputs = new Map()
  function read(path) {
    const bytes = controlBytes(path, limit)
    if (!bytes) throw new Error('必要な入力がありません')
    const sha256 = digest(bytes)
    if (inputs.has(path) && inputs.get(path) !== sha256) throw new Error('照合中に入力が変わりました')
    inputs.set(path, sha256)
    return bytes
  }
  const base = read(basePath), excel = read(excelPath), structured = read(planPath)
  const current = review(authority, base, excel, structured)
  let report = current.report
  if (action !== 'check' && !read(prior).equals(json(report))) {
    throw new Error('正本・入力3版と前回報告が一致しません')
  }
  if (action === 'recheck') {
    const revised = review(authority, base, read(revisedExcel), read(revisedPlan))
    verifyResolution(current.plan, revised.plan)
    report = revised.report
  }
  let output = json(report)
  if (action === 'apply') {
    if (report.status !== 'ready') throw new Error('同期保留。両案を確認して再照合してください')
    output = synchronize(authority, excel, structured).output
    report = { ...report, savedSHA256: digest(output) }
  }
  for (const path of inputs.keys()) read(path)
  writeFileSync(target, output, { flag: 'wx', mode: 0o600, flush: true })
  return report
}

if (import.meta.main) {
  try {
    const report = runConflictCommand(process.argv.slice(2))
    console.log(JSON.stringify(report))
    if (report.status === 'hold') process.exitCode = 2
  } catch (err) {
    // File-system errors can contain customer paths. Never echo them.
    console.error(err.code === 'EEXIST' ? '出力先が既に存在します' : err.code || err.name !== 'Error' ? '入力または出力を確認してください' : err.message)
    process.exitCode = 1
  }
}

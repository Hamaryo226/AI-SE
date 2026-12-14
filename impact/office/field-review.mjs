// Offline A06 preflight. Never launch Office, execute VBA or infer human acceptance.
import { mkdirSync, writeFileSync, readFileSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import { base, release } from '../src/distribution.mjs'
import { controlBytes, digest, parseJson } from '../src/policy.mjs'
import { parseTrialJson } from '../src/trial-json.mjs'
import { fingerprint, visible } from '../src/witness.mjs'
import { unpack, xml } from './package.mjs'
import { synchronize } from './synchronization.mjs'
import { slidesMatch } from './relationships.mjs'
import { verifyPdfPages } from './pdf-pages.mjs'

const cases = ['windows','macos'].flatMap(os => ['xlsx','xlsm'].flatMap(format =>
  ['cells','media'].map(change => ({ id: [os,format,change].join('-'), os, format, change }))))
const build = digest(JSON.stringify([
  'office/relationships.mjs','office/pdf-pages.mjs','office/preservation.mjs','office/impact.json',
  'office/sync.mjs','office/synchronization.mjs','office/documents.mjs','office/package.mjs',
  'office/png.mjs','office/conflicts.mjs','office/sample-review.mjs','office/sample-expected.json',
  'src/policy.mjs','src/trial-json.mjs','src/witness.mjs','office/field-review.mjs','tools/office-field.mjs'
].map(file => [file,digest(readFileSync(join(base,file)))])))
const header = { schema: 'ai-se/office-field/v1', release, build }
const count = n => Number.isSafeInteger(n) && n >= 1 && n <= 1000
const keys = (item, sample) => !!item && typeof item === 'object' && !Array.isArray(item) &&
  equal(Object.keys(item).sort(), Object.keys(sample).sort())
function requireRecord(ok, field) {
  if (!ok) throw Error('A06 記録不一致 ' + field)
}

export function bytes(file) {
  const data = controlBytes(file, 64 * 1024 * 1024)
  requireRecord(data?.length, '証跡の欠落または空ファイル')
  return data
}

function template(target, pages, slides) {
  const { id, format, change } = target
  const checks = [
    '既知の仕様の抽出','セルと改訂履歴の更新','原本保全・対象外の値・数式・罫線・書式・結合・印刷設定',
    change === 'media' ? '指定図形とPNGの変更・他は保持' : '全図形・画像を保持',
    'Excel正本と構造化正本で更新','両方向で競合を表示・未出力・双方保持','署名・保護が不明なら保存停止',
    'Microsoft Excelで再表示・修復なし', ...(format === 'xlsm' ? ['VBA未実行・プロジェクト保持'] : [])
  ]
  const files = ['original.'+format,'plan.json','diff.json','output.'+format,'print.pdf','briefing.pptx','witness.txt']
  const row = item => ({ item, status:'未検証', observation:'' })
  const numbered = n => Array.from({length:n}, (_,i) => row(i+1))
  return {
    ...header, ...target, expected:{pages,slides}, source:'未測定', blocker:'',
    environment:{osVersion:'',excelVersion:'',powerPointVersion:''}, human:{reviewer:'',at:''},
    sha256:Object.fromEntries(files.map(name => [id+'-'+name,''])),
    excel:checks.map(row), pages:numbered(pages), slides:numbered(slides),
    observed:{pages:null,slides:null}
  }
}

export function prepare(dir, pages=1, slides=3) {
  requireRecord(count(pages) && count(slides), '予定ページ数・枚数')
  mkdirSync(dir, {mode:0o700})
  function write(id, value) {
    writeFileSync(join(dir,id+'.json'),JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600})
  }
  write('plan',{...header,pages,slides})
  for (const target of cases) write(target.id,template(target,pages,slides))
  return cases.map(c => c.id)
}

// Reproduce the recorded structured update from its pinned input, without writing any file.
function workbook({format,change,id}, get) {
  const original = get('original.'+format), output = get('output.'+format)
  const plan = get('plan.json'), config = parseJson(plan)
  requireRecord(config.originalSHA256 === digest(original) && typeof config.sheetName === 'string' &&
    config.sheetName.isWellFormed() && config.sheetName.trim(), id+' 原本・シート名')
  const replay = synchronize('structured', original, plan)
  const diff = parseJson(get('diff.json'))
  const before = unpack(original), after = unpack(output)
  // ZIP compression may differ across Node builds. Compare every expanded part.
  requireRecord(equal(diff,{...replay.report,saved:digest(output)}) && equal(after,unpack(replay.output)) &&
    diff.changed.length >= 2, id+' 更新差分')
  const vba = before.get('xl/vbaProject.bin')
  const macro = xml(before,'[Content_Types].xml').includes('application/vnd.ms-excel.sheet.macroEnabled.main+xml')
  requireRecord(format === 'xlsm'
    ? macro && vba?.length >= 512 && vba.subarray(0,8).toString('hex') === 'd0cf11e0a1b11ae1' &&
      digest(vba) === diff.vbaSHA256 && vba.equals(after.get('xl/vbaProject.bin'))
    : !macro && !vba && !after.has('xl/vbaProject.bin'), id+' VBA')
  const modified = diff.drawings.filter(part => !before.get(part).equals(after.get(part)))
  requireRecord(change === 'cells' ? !diff.drawings.length :
    modified.some(p => p.startsWith('xl/drawings/')) && modified.some(p => p.startsWith('xl/media/')), id+' 図形・画像')
  // Keep the validated input in memory. An omitted drawings list means [] in synchronize.
  const {originalSHA256, drawings = [], ...fields} = config
  return {originalSHA256, plan:{...fields,drawings}}
}

function inspect(dir, sheet, expected, witnesses, workbooks) {
  const {id,expected:totals} = expected
  const {source,blocker,environment,human,sha256,excel,pages,slides,observed,...fixed} = sheet
  const groups = {excel,pages,slides}
  requireRecord(equal(fixed,{...header,id,os:expected.os,format:expected.format,change:expected.change,expected:totals}), id+' 対象版・計画')
  requireRecord(['未測定','模擬','実機'].includes(source) && typeof blocker === 'string' && blocker.isWellFormed() &&
    ['environment','human','sha256','observed'].every(k => keys(sheet[k],expected[k])), id+' 記録形式')
  const remaining = [], failures = []
  const items = {}
  for (const [name,rows] of Object.entries(groups)) {
    requireRecord(Array.isArray(rows) && rows.length === expected[name].length, id+' '+name+' 件数')
    const start = remaining.length, failed = failures.length
    for (const [i,row] of rows.entries()) {
      const location = name+' '+expected[name][i].item
      requireRecord(keys(row,expected[name][i]) && row.item === expected[name][i].item &&
        ['未検証','合格','不合格'].includes(row.status) && typeof row.observation === 'string', id+' '+location)
      if (source !== '実機' || row.status === '未検証') remaining.push(location)
      if (row.status !== '未検証') {
        requireRecord(source !== '未測定' && visible(row.observation), id+' '+location+' 観測')
        if (source === '実機' && row.status === '不合格') failures.push(location)
      }
    }
    items[name] = failures.length > failed ? '不合格' : remaining.length > start ? '未検証' : '記録充足'
  }
  const measured = source === '実機' && Object.values(groups).some(rows => rows.some(r => r.status !== '未検証'))
  if (measured) {
    const {at,reviewer} = human
    requireRecord(Object.values(environment).every(visible) && visible(reviewer) && visible(at) &&
      Date.parse(at) <= Date.now() && new Date(at).toISOString() === at, id+' 環境・目視担当者・日時')
    function get(name) {
      const file = id+'-'+name
      const data = bytes(join(dir,file))
      requireRecord(digest(data) === sha256[file], file+' SHA-256')
      return data
    }
    const proof = new TextDecoder('utf8',{fatal:true}).decode(get('witness.txt')).replaceAll('\r\n','\n')
    // Normalize only the body for reuse checks. The file hash and case ID stay exact.
    requireRecord(proof.startsWith(id+'\n') && !proof.includes('\0'), id+' 目視記録の形式')
    const key = fingerprint(proof.slice(id.length+1))
    requireRecord(key && !witnesses.has(key), id+' 目視記録の形式・重複')
    witnesses.add(key)
    if (items.excel === '記録充足') workbooks.set(id,workbook(expected,get))
    for (const name of ['pages','slides']) {
      if (items[name] !== '記録充足') continue
      requireRecord(observed[name] === totals[name], id+' '+name+' 実数')
      if (name === 'pages') {
        const pdf = get('print.pdf')
        requireRecord(!pdf.includes('LibreOffice') && verifyPdfPages(pdf,totals.pages), id+' PDF')
      } else {
        const data = get('briefing.pptx')
        let valid = false
        try { valid = slidesMatch(unpack(data), totals.slides) } catch { /* unreadable package */ }
        requireRecord(valid, id+' PowerPoint')
      }
    }
  }
  // Only an explicitly empty field clears a blocker, even if the content is invisible.
  const blocked = blocker !== ''
  if (blocked) {
    for (const name of Object.keys(items)) if (items[name] === '記録充足') items[name] = '未検証'
  }
  return {id,source,items,remaining,failures,blocked,
    status:failures.length ? '不合格' : remaining.length || blocked ? '保留' : '記録充足'}
}

// Compare only the same format and change on both OSes. Do not count a pair as
// an extra deliverable or expose the plan's cell values in the report.
function comparePairs(results, workbooks) {
  return cases.filter(c => c.os === 'windows').map(({format,change}) => {
    const rows = results.filter(r => r.id.endsWith('-'+format+'-'+change))
    const pair = {format,change,original:null,plan:null,status:'保留'}
    const [a,b] = rows.map(row => workbooks.get(row.id))
    if (!a || !b) return pair
    pair.original = a.originalSHA256 === b.originalSHA256
    pair.plan = equal(a.plan,b.plan)
    if (!pair.original || !pair.plan) {
      pair.status = '不合格'
      for (const row of rows) {
        if (!pair.original) row.failures.push('excel 両OSの原本不一致')
        if (!pair.plan) row.failures.push('excel 両OSの更新計画不一致')
        row.items.excel = row.status = '不合格'
      }
    } else if (rows.every(r => r.items.excel === '記録充足')) {
      pair.status = '記録充足'
    }
    return pair
  })
}

export function report(dir) {
  let pages = 1, slides = 3
  if (dir !== undefined) {
    requireRecord(lstatSync(dir).isDirectory(), '記録先')
    const plan = parseTrialJson(bytes(join(dir,'plan.json')))
    pages = plan.pages
    slides = plan.slides
    requireRecord(equal(plan,{...header,pages,slides}) && count(pages) && count(slides), '対象版・予定数')
  }
  const witnesses = new Set(), workbooks = new Map()
  const results = cases.map(target => {
    const expected = template(target,pages,slides)
    const data = dir === undefined ? undefined : bytes(join(dir,target.id+'.json'))
    const result = inspect(dir,data ? parseTrialJson(data) : expected,expected,witnesses,workbooks)
    if (data) result.sheetSHA256 = digest(data)
    return result
  })
  const pairs = comparePairs(results,workbooks)
  const items = results.flatMap(r => Object.values(r.items))
  const total = items.length
  const recorded = items.filter(s => s === '記録充足').length
  const failed = items.filter(s => s === '不合格').length
  const readyForReview = results.every(r => r.status === '記録充足') && pairs.every(p => p.status === '記録充足')
  return {...header, test:'A06', expected:{pages,slides}, scope:'両OSのMicrosoft Office実機申告と目視記録の点検。実行事実・本人性・最終受入は人間が確認。',
    status:failed ? '不合格' : readyForReview ? '記録充足' : '保留', readyForReview, humanAcceptance:'未判定',
    deliverables:{total,recorded,failed,unverified:total-recorded-failed,percent:100*recorded/total}, pairs, results}
}

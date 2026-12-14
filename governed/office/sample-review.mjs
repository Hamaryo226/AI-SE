// Extra A06 check for the bundled XLSX only. Never create tickets or launch Office.
import { join } from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import { digest, parseJson } from '../src/policy.mjs'
import { parseTrialJson } from '../src/trial-json.mjs'
import { bytes, report } from './field-review.mjs'
import { extract } from './documents.mjs'
import { unpack } from './package.mjs'

const answerSHA256 = '95fe9360eb7eaddde273a5134b3b4fb09aa310c6ec7e4925a2f1ba8ac47e0ad2'

// Bind the extra reads to the ticket and evidence already validated by report().
function pinned(file, expected) {
  const data = bytes(file)
  if (digest(data) !== expected) throw Error('A06 指紋不一致')
  return data
}

function inspect(dir, row, change, answer) {
  const { id } = row
  const { sha256 } = parseTrialJson(pinned(join(dir,id+'.json'),row.sheetSHA256))
  function get(name) {
    const key = id+'-'+name
    return pinned(join(dir,key),sha256[key])
  }
  const original = get('original.xlsx'), output = get('output.xlsx')
  const plan = parseJson(get('plan.json')), diff = parseJson(get('diff.json'))
  const reasons = []
  const check = {id,changed:diff.changed.length,reasons}
  // Other templates may not contain the sample's sheet, cells or drawings.
  if (digest(original) !== answer.originalSHA256) {
    reasons.push('原本')
    return check
  }
  if (plan.sheet !== answer.sheet || plan.sheetName !== answer.sheetName) reasons.push('対象シート')
  const refs = Object.keys(answer.changes).sort()
  const keys = Object.keys(plan.changes)
  if (refs.some(k => !Object.hasOwn(plan.changes,k))) reasons.push('指定漏れ')
  if (keys.some(k => !Object.hasOwn(answer.changes,k))) reasons.push('対象外指定')
  if (keys.some(k => refs.includes(k) && !equal(plan.changes[k],answer.changes[k]))) reasons.push('更新値')
  const drawings = (plan.drawings ?? []).map(({png,...fields}) =>
    png === undefined ? fields : {...fields,pngSHA256:digest(Buffer.from(png,'base64'))})
  if (!equal(drawings,change === 'media' ? answer.media : [])) reasons.push('図形・画像計画')

  if (!equal([...diff.changed].sort(),refs)) reasons.push('変更セル集合')
  const values = extract(output,answer.sheet,[...refs,...Object.keys(answer.unchanged)])
  if (refs.some(k => values[k] !== answer.changes[k].value)) reasons.push('更新結果')
  if (Object.entries(answer.unchanged).some(([k,v]) => values[k] !== v)) reasons.push('対象外変更')

  // Check expanded parts independently of the synchronizer and its change list.
  const before = unpack(original), after = unpack(output)
  const [drawing,image] = answer.media
  const expected = change === 'media'
    ? [answer.updatedDrawingSHA256,image.pngSHA256] : [drawing.before,image.before]
  if (digest(after.get(answer.sheet)) !== answer.updatedSheetSHA256) reasons.push('シート全体')
  if (!equal([drawing,image].map(item => digest(after.get(item.part))),expected)) reasons.push('図形・画像結果')
  const reviewed = [answer.sheet,drawing.part,image.part]
  if (before.size !== after.size || [...before].some(([key,data]) =>
    !reviewed.includes(key) && !after.get(key)?.equals(data))) reasons.push('対象外部品')
  return check
}

export function officeSample(args) {
  const [dir,change] = args
  if (args.length !== 2 || !dir?.trim() || /^([\\/]{2}|--)/.test(dir) || !['cells','media'].includes(change)) {
    throw Error('A06 node ai-se.mjs office-sample DIR cells|media')
  }
  try {
    const answer = parseJson(pinned(join(import.meta.dirname,'sample-expected.json'),answerSHA256))
    const current = report(dir)
    if (answer.sample !== current.release+'/prepare-sample/xlsx') throw Error('A06 対象版不一致')
    const pair = current.pairs.find(p => p.format === 'xlsx' && p.change === change)
    const rows = current.results.filter(r => r.id.endsWith('-xlsx-'+change))
    const checks = rows.filter(r => r.items.excel === '記録充足').map(r => inspect(dir,r,change,answer))
    const failed = rows.some(r => r.items.excel === '不合格') || checks.some(c => c.reasons.length)
    const result = failed ? '不合格' : pair.status === '記録充足' && checks.length === 2 ? '正解一致' : '保留'
    if (result !== '正解一致') process.exitCode = 2
    return {release:current.release,scope:'同梱xlsxの指定した1組のみ',answerSHA256,pair,checks,result,
      review:current.status,deviceVerification:'未確認',humanAcceptance:current.humanAcceptance}
  } catch {
    throw Error('A06 同梱の正解表、対象版、試験票と証跡を確認してください')
  }
}

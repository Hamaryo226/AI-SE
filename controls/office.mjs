// A06 synthetic replay. Only the bundled XLSX sample has a fixed answer here.
import assert from 'node:assert/strict'
import {mkdtempDisposableSync, readFileSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {isDeepStrictEqual as equal} from 'node:util'
import {digest, parseJson} from '../refreshed/src/policy.mjs'
import {bytes, prepare, report} from '../refreshed/office/field-review.mjs'
import {xlsxInputs} from '../refreshed/office/preservation.mjs'
import {synchronize} from '../refreshed/office/synchronization.mjs'
import {extract} from '../refreshed/office/documents.mjs'
import {pack, unpack, xml} from '../refreshed/office/package.mjs'

const answerSHA256 = '459281381f6bf37892d18d79e9c1283056679d9bb112a1b0a5549410464caab8'
const raw = readFileSync(new URL('./office/expected.json',import.meta.url))
assert.equal(digest(raw),answerSHA256,'A06 同梱様式の正解表が変わりました')
const answer = parseJson(raw)
const refs = Object.keys(answer.changes).sort()

// The old inspector validated the replay. Bind the additional comparison to
// those exact sheets and files, without trusting a supplied result or paths.
function inspectSample(dir,row,change) {
  const sheet = bytes(join(dir,row.id+'.json'))
  assert.equal(digest(sheet),row.sheetSHA256,'A06 試験票が変わりました')
  const {sha256} = parseJson(sheet)
  function get(name) {
    const key = row.id+'-'+name
    const data = bytes(join(dir,key))
    assert.equal(digest(data),sha256[key],'A06 証跡が変わりました')
    return data
  }
  const original = get('original.xlsx'), output = get('output.xlsx')
  const plan = parseJson(get('plan.json')), diff = parseJson(get('diff.json'))
  const reasons = []
  if (digest(original) !== answer.originalSHA256) reasons.push('原本')
  if (plan.sheet !== answer.sheet || plan.sheetName !== answer.sheetName) reasons.push('対象シート')
  const keys = Object.keys(plan.changes)
  if (refs.some(k => !keys.includes(k))) reasons.push('指定漏れ')
  if (keys.some(k => !refs.includes(k))) reasons.push('対象外指定')
  if (keys.some(k => refs.includes(k) && !equal(plan.changes[k],answer.changes[k]))) reasons.push('更新値')
  const drawings = (plan.drawings ?? []).map(({png,...fields}) =>
    png === undefined ? fields : {...fields,pngSHA256:digest(Buffer.from(png,'base64'))})
  if (!equal(drawings,change === 'media' ? answer.media : [])) reasons.push('図形・画像計画')

  // Check actual changes as well. A plan can name seven cells but leave one
  // untouched, or substitute a different seventh cell.
  if (!equal([...diff.changed].sort(),refs)) reasons.push('変更セル集合')
  const values = extract(output,answer.sheet,[...refs,...Object.keys(answer.unchanged)])
  if (refs.some(k => values[k] !== answer.changes[k].value)) reasons.push('更新結果')
  if (Object.entries(answer.unchanged).some(([k,v]) => values[k] !== v)) reasons.push('対象外変更')
  const parts = unpack(output)
  const [drawing,image] = answer.media
  const expected = change === 'media'
    ? [answer.updatedDrawingSHA256,image.pngSHA256] : [drawing.before,image.before]
  if (!equal([drawing,image].map(item => digest(parts.get(item.part))),expected)) reasons.push('図形・画像結果')
  return {id:row.id,changed:diff.changed.length,reasons}
}

export function compareSample(dir,change) {
  assert.ok(['cells','media'].includes(change))
  const current = report(dir)
  assert.equal(current.release,'0.16.11')
  const pair = current.pairs.find(p => p.format === 'xlsx' && p.change === change)
  const rows = current.results.filter(r => r.id.endsWith('-xlsx-'+change))
  const checks = rows.filter(r => r.items.excel === '記録充足').map(r => inspectSample(dir,r,change))
  const failed = rows.some(r => r.items.excel === '不合格') || checks.some(c => c.reasons.length)
  const result = failed ? '不合格' : pair.status === '記録充足' && checks.length === 2 ? '正解一致' : '保留'
  return {pair,checks,result,review:current.status,humanAcceptance:current.humanAcceptance}
}

// Deliberately exercise the device-declaration path in a private disposable
// directory. Never export the sheets or treat these assertions as observations.
function submit(dir,id,variant) {
  const file = join(dir,id+'.json'), sheet = parseJson(bytes(file))
  const inputs = xlsxInputs(), plan = inputs[sheet.change]
  let original = inputs.before
  if (variant === 'margin') {
    const parts = unpack(original), page = xml(parts,plan.sheet)
    const revised = page.replace('left="0.25"','left="0.45"')
    assert.notEqual(revised,page)
    parts.set(plan.sheet,Buffer.from(revised))
    original = pack(parts)
    plan.originalSHA256 = digest(original)
  }
  if (variant === 'revision') plan.changes.B25.value = '0.3'
  if (variant === 'omit') for (const key of ['B25','C25','D25']) delete plan.changes[key]
  if (variant === 'swap') delete plan.changes.D25
  if (variant === 'extra' || variant === 'swap') plan.changes.E25 = {base:'未承認',value:'合成用変更'}
  if (variant === 'noop') plan.changes.B25.value = plan.changes.B25.base
  if (variant === 'caption') plan.drawings[0].text = '合成用別案'
  if (variant === 'image') plan.drawings[1].png = unpack(original).get('xl/media/image2.png').toString('base64')
  if (variant === 'order') {
    plan.changes = Object.fromEntries(Object.entries(plan.changes).reverse())
    if (sheet.change === 'cells') delete plan.drawings
  }
  const config = JSON.stringify(plan,null,variant === 'order' ? 2 : 0)
  const replay = synchronize('structured',original,config)
  for (const [name,data] of Object.entries({
    'original.xlsx':original,'plan.json':config,'output.xlsx':replay.output,
    'diff.json':JSON.stringify(replay.report),'witness.txt':id+'\n合成試験専用 '+id
  })) {
    const key = id+'-'+name
    writeFileSync(join(dir,key),data,{flag:'wx',mode:0o600})
    sheet.sha256[key] = digest(data)
  }
  sheet.source = '実機'
  sheet.human = {reviewer:'架空',at:'2020-01-01T00:00:00.000Z'}
  sheet.environment = {osVersion:'合成',excelVersion:'合成',powerPointVersion:'合成'}
  for (const row of sheet.excel) Object.assign(row,{status:'合格',observation:'合成試験 '+row.item})
  writeFileSync(file,JSON.stringify(sheet))
}

function exercise(root,id,change,windows,macos) {
  const dir = join(root,id)
  prepare(dir)
  submit(dir,'windows-xlsx-'+change,windows)
  if (macos !== 'missing') submit(dir,'macos-xlsx-'+change,macos)
  return {id,windows,macos,...compareSample(dir,change)}
}

export function office() {
  const temp = mkdtempDisposableSync(join(tmpdir(),'A06 正解照合-'))
  try {
    const cases = [
      ['cells','cells','normal','order'],
      ['media','media','order','normal'],
      ['DOC-pair-original','cells','normal','margin'],
      ['DOC-pair-plan','cells','revision','normal'],
      ['incomplete','cells','normal','missing'],
      ...['margin','revision','omit','extra','swap','noop','caption','image'].map(v =>
        ['both-'+v,['caption','image'].includes(v) ? 'media' : 'cells',v,v])
    ].map(args => exercise(temp.path,...args))
    const shared = cases.filter(c => c.id.startsWith('both-'))
    return {release:'0.16.11',scope:'同梱xlsxの合成票。実機・目視・承認に加算しない',answerSHA256,
      measured:0,required:24,humanAcceptance:'未判定',
      sharedErrors:shared.length,recordedDespiteError:shared.filter(c => c.pair.status === '記録充足').length,
      detected:shared.filter(c => c.result === '不合格').length,cases}
  } finally { temp.remove() }
}

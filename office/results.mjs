// Build a read-only snapshot of the synthetic laboratory. No model or product is launched.
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { trace } from '../src/trace.mjs'
import { digest } from './package.mjs'
import { update } from './documents.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const templateHash = '829c37a8d5ac98ce5936c866750f9f0642ee598c9a90a45fb5d66c9cf4607fc5'
const yen = n => Number(n).toLocaleString('ja-JP') + '円'
const median = values => [...values].sort((a,b) => a-b)[Math.floor(values.length / 2)].toFixed(3)

function observations(evidence) {
  const [data, old, numbers, renewal, billing, message, migration, permission, batch, restart, rerun] =
    evidence.steps.map(step => step.checked)
  const counts = numbers.counts
  assert.equal(counts.ready + counts.hold, counts.input)
  assert.equal(migration.restoredSha256, data.sourceSha256)
  const comparison = migration.comparison
  const scans = evidence.timings.flatMap(t => t.scanMs)
  const indexes = evidence.timings.flatMap(t => t.indexMs)
  const states = { PENDING:'申請', RETURNED:'差戻し', ACCEPTED:'承認' }
  return [
    data.rows + '件を再現。法人AとBの同じ番号 ' + data.keys[0].split('/')[1] + ' を別会員として保持。',
    '固定長の出力は ' + old.fixed + '。同じ法人でも別支店からは' + old.crossBranch + '。',
    numbers.old + ' を ' + numbers.next + ' に移行。' + counts.input + '件中、送信候補は' + counts.ready + '件、旧番号のない' + counts.hold + '件は保留。',
    renewal.states.map((s,i) => i === 2 && s === 'PENDING' ? '再申請' : states[s]).join('、') + 'を記録。別契約の二重申請、旧参照での承認と自己承認を拒否。',
    '旧請求' + yen(billing.historical.total) + 'を保持。新請求' + yen(billing.bill.total) + 'を消し込み、未収残高は' + yen(billing.paid.due) + '。',
    '会員 ' + message.first.memberId + ' の月額は' + yen(message.first.feeYen) + '。再送は' + message.replay + 'し、内容の違う再送は' + message.conflict + '。',
    migration.interruptedAt + '件で中断後、現新とも' + comparison.count[0] + '件、' + yen(comparison.feeYen[0]) + 'で一致。' +
      yen(migration.driftDetected[1] - migration.driftDetected[0]) + 'の差異を検出し、正常時に旧表を復元。',
    '月額' + yen(permission.after.fee) + 'と担当者の更新権限を維持。他法人の会員は' + permission.crossTenant + '。',
    batch.count.toLocaleString('ja-JP') + '件の出力が一致。各' + scans.length + '回の中央値は線形探索' + median(scans) +
      'ミリ秒、索引参照' + median(indexes) + 'ミリ秒。',
    '旧入力の再開点を拒否して再移行。入力ハッシュ先頭8桁は ' + restart.discarded.slice(0,8) + ' から ' + restart.restart.slice(0,8) + ' に変化。',
    '再実行時に移行結果と夜間CSVが一致。移行結果のハッシュ先頭8桁は ' + rerun.targetSha256.slice(0,8) + '。'
  ].map(text => text.replace(/。(?!$)/g,'。\n'))
}

export function buildResults() {
  const inputs = {}
  function read(file) {
    const bytes = readFileSync(join(root, file))
    inputs[file] = digest(bytes)
    return bytes
  }
  const ledger = JSON.parse(readFileSync(join(root,'evidence/lab-trace.json')))
  // trace() checks the entire ledger. Only the ordered entries supply data to these sheets.
  inputs['evidence/lab-trace.json#/entries'] = digest(JSON.stringify(ledger.entries))
  const stories = JSON.parse(read('lab/stories.json'))
  const evidence = JSON.parse(read('lab/evidence.json'))
  const result = trace(root, ledger)
  assert.equal(result.linked, 11)
  assert.deepEqual(result.open, [])
  assert.deepEqual(result.scope, ['model'])
  assert.equal(ledger.catalog.sha256, inputs['lab/stories.json'])
  assert.equal(ledger.entries[0].evidence.sha256, inputs['lab/evidence.json'])
  const descriptions = observations(evidence)
  const entries = evidence.steps.map(step => result.byTest[step.test])
  const pages = [
    {
      summary:'合成データの11件で期待値と一致。計時を除く結果は' + ledger.repeatCount + '回同じ。実製品の試験と人間による受入は未完了。',
      rows:entries.map((entry,i) => [entry.test, entry.title.replace('、8桁連携','、\n8桁連携'), descriptions[i], entry.unverified])
    },
    {
      summary:'業務モデルの結果を実案件に適用する前に、各担当者が次の項目を確認します。人間による最終承認は未実施です。',
      rows:entries.map(entry => [entry.test, entry.requirement + '\n' + entry.group + '（' + entry.projectRequirements.join('、') + '）',
        entry.unverified, stories[entry.story].handoff])
    }
  ]
  let output = read('office/templates/results.xlsx')
  assert.equal(digest(output), templateHash, '試験結果の様式が変更されています')
  for (const [page, {summary,rows}] of pages.entries()) {
    const slot = value => ({ base:'差し込み', value })
    const changes = {B5:slot(summary)}
    rows.forEach((row,i) => row.forEach((text,j) => {changes['BCDE'[j] + (i+8)] = slot(text)}))
    output = update(output, {sheet:'xl/worksheets/sheet' + (page+1) + '.xml', changes}).output
  }
  const report = {
    scope:'合成データの業務モデル。実システム、実Officeの受入は未検証。',
    humanAcceptance:result.humanAcceptance, environment:evidence.environment,
    linked:result.linked, repeatCount:ledger.repeatCount, inputs,
    xlsxSHA256:digest(output),
    trace:entries.map(({test,story,requirement,evidence},index) =>
      ({test,story,requirement,row:index+8,pointer:evidence.pointer}))
  }
  return { output, report }
}

function print(output) {
  const dir = mkdtempSync(join(tmpdir(), 'ai-se-report-'))
  try {
    const profile = pathToFileURL(join(dir,'profile')).href
    const env = {...process.env}
    if (process.platform === 'darwin' && !env.FONTCONFIG_FILE) {
      env.FONTCONFIG_FILE = join(dir,'fonts.conf')
      writeFileSync(env.FONTCONFIG_FILE, '<fontconfig><dir>/System/Library/Fonts</dir><cachedir prefix="relative">cache</cachedir></fontconfig>')
    }
    const run = args => execFileSync('soffice', ['-env:UserInstallation=' + profile, '--headless', ...args],
      { env, cwd:dir, encoding:'utf8', timeout:60000 })
    const converter = run(['--version']).trim()
    writeFileSync(join(dir,'results.xlsx'),output,{flag:'wx'})
    run(['--convert-to','pdf','--outdir',dir,join(dir,'results.xlsx')])
    const bytes = readFileSync(join(dir,'results.pdf'))
    assert.equal(bytes.subarray(0,5).toString(),'%PDF-')
    return {converter,bytes}
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [target, option] = process.argv.slice(2)
  if (!target || (option && option !== '--pdf')) throw Error('node office/results.mjs 新規出力先 [--pdf]')
  const { output, report } = buildResults()
  const destination = resolve(target)
  mkdirSync(destination)
  writeFileSync(join(destination,'results.xlsx'),output,{flag:'wx'})
  if (option) {
    const { converter, bytes } = print(output)
    writeFileSync(join(destination,'results.pdf'),bytes,{flag:'wx'})
    Object.assign(report,{converter, pdfSHA256:digest(bytes)})
  }
  writeFileSync(join(destination,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
}

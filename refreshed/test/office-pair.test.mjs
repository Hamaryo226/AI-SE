// Synthetic A06 declarations in a disposable directory. No Office or VBA execution.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { base } from '../src/distribution.mjs'
import { digest, read } from '../src/policy.mjs'
import { prepare, report } from '../office/field-review.mjs'
import { xlsxInputs } from '../office/preservation.mjs'
import { synchronize } from '../office/synchronization.mjs'
import { pack, unpack, xml } from '../office/package.mjs'
import { pdfSample } from './office-fixture.mjs'

function setup(t) {
  const temp = mkdtempDisposableSync(join(tmpdir(),'A06 両OS-'))
  t.after(() => temp.remove())
  const dir = join(temp.path,'架空の申告')
  const ids = prepare(dir)
  function submit(id,{margin=false,revision=false,order=false,caption=false,blocker='',source='実機'}={}) {
    const path = join(dir,id+'.json'), sheet = read(path)
    const {format,change} = sheet
    const inputs = xlsxInputs(), config = inputs[change]
    const parts = unpack(inputs.before)
    if (format === 'xlsm') {
      // Non-executable placeholder with only the signature bytes expected by the inspector.
      const inert = Buffer.alloc(512)
      inert.write('d0cf11e0a1b11ae1','hex')
      parts.set('xl/vbaProject.bin',inert)
      parts.set('[Content_Types].xml',Buffer.from(xml(parts,'[Content_Types].xml').replace(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
        'application/vnd.ms-excel.sheet.macroEnabled.main+xml')))
    }
    if (margin) {
      const page = xml(parts,config.sheet)
      const changed = page.replace('left="0.25"','left="0.45"')
      assert.notEqual(page,changed)
      parts.set(config.sheet,Buffer.from(changed))
    }
    const original = pack(parts)
    config.originalSHA256 = digest(original)
    if (revision) config.changes.B25.value = '0.3'
    if (caption) config.drawings[0].text = '合成差し替え用の文言'
    const reverse = obj => Object.fromEntries(Object.entries(obj).reverse())
    if (order) {
      config.changes = reverse(config.changes)
      if (change === 'cells') delete config.drawings
    }
    const plan = JSON.stringify(order ? reverse(config) : config,null,order ? 2 : 0)
    const replay = synchronize('structured',original,plan)
    function attach(name,data) {
      const key = id+'-'+name
      writeFileSync(join(dir,key),data)
      sheet.sha256[key] = digest(data)
    }
    attach('original.'+format,original)
    attach('plan.json',plan)
    attach('diff.json',JSON.stringify(replay.report))
    attach('output.'+format,replay.output)
    attach('print.pdf',pdfSample(1))
    attach('briefing.pptx',readFileSync(join(base,'office/examples/membership/briefing.pptx')))
    attach('witness.txt',id+'\n架空の観測 '+id)
    sheet.source = source
    sheet.blocker = blocker
    sheet.human = {reviewer:'試験用',at:'2020-01-01T00:00:00.000Z'}
    sheet.environment = {osVersion:'架空',excelVersion:'架空',powerPointVersion:'架空'}
    sheet.observed = {...sheet.expected}
    for (const row of [...sheet.excel,...sheet.pages,...sheet.slides]) {
      row.status = '合格'
      row.observation = '合成 '+row.item
    }
    writeFileSync(path,JSON.stringify(sheet))
  }
  return {dir,ids,submit}
}

test('A06 両OSの4組。キー順・空白・図形変更なしの省略は同等で、人間の承認は未判定',t => {
  const {dir,ids,submit} = setup(t)
  for (const id of ids) submit(id,{order:id.startsWith('windows-')})
  const review = report(dir)
  assert.equal(review.readyForReview,true)
  assert.equal(review.humanAcceptance,'未判定')
  assert.equal(review.pairs.length,4)
  assert.equal(review.deliverables.recorded,24)
  for (const pair of review.pairs) {
    assert.equal(pair.original,true)
    assert.equal(pair.plan,true)
    assert.equal(pair.status,'記録充足')
  }
})

test('A06 原本の余白が違うと両側のExcelだけが失敗。修正後に再判定する',t => {
  const {dir,ids,submit} = setup(t)
  for (const id of ids) submit(id,{margin:id === 'macos-xlsx-cells'})
  const review = report(dir)
  assert.deepEqual(review.pairs[0],{format:'xlsx',change:'cells',original:false,plan:true,status:'不合格'})
  assert.equal(review.status,'不合格')
  assert.equal(review.readyForReview,false)
  assert.equal(review.deliverables.failed,2)
  assert.equal(review.deliverables.recorded,22)
  for (const row of review.results.filter(r => r.id.endsWith('-xlsx-cells'))) {
    assert.deepEqual(row.items,{excel:'不合格',pages:'記録充足',slides:'記録充足'})
    assert.deepEqual(row.failures,['excel 両OSの原本不一致'])
    assert.equal(row.status,'不合格')
  }
  submit('macos-xlsx-cells')
  assert.equal(report(dir).readyForReview,true)
})

test('A06 改訂番号と図形の更新値の差はCLIで検出し、値は出力しない',t => {
  const {dir,ids,submit} = setup(t)
  for (const id of ids) submit(id,{revision:id === 'windows-xlsx-cells',caption:id === 'macos-xlsm-media'})
  const result = spawnSync(process.execPath,[join(base,'tools/office-field.mjs'),'report',dir],{encoding:'utf8'})
  assert.equal(result.status,2)
  assert.doesNotMatch(result.stdout+result.stderr,/合成差し替え用の文言/)
  const review = JSON.parse(result.stdout)
  assert.equal(review.status,'不合格')
  assert.equal(review.deliverables.failed,4)
  assert.equal(review.deliverables.recorded,20)
  assert.deepEqual(review.pairs.map(p => [p.original,p.plan]),[[true,false],[true,true],[true,true],[true,false]])
  for (const row of review.results.filter(r => r.status === '不合格')) {
    assert.deepEqual(row.failures,['excel 両OSの更新計画不一致'])
  }
})

test('A06 片側が未測定・模擬・保留なら他方を残し、別組で充足を補わない',t => {
  const {dir,submit} = setup(t)
  submit('windows-xlsx-cells')
  submit('macos-xlsx-media')
  submit('windows-xlsx-media',{source:'模擬',revision:true})
  submit('windows-xlsm-media')
  submit('macos-xlsm-media',{blocker:'再確認待ち'})
  const review = report(dir)
  assert.equal(review.status,'保留')
  assert.equal(review.readyForReview,false)
  assert.equal(review.deliverables.recorded,9)
  assert.ok(review.pairs.every(p => p.status === '保留'))
  assert.deepEqual(review.pairs.slice(0,3).map(p => [p.original,p.plan]),[[null,null],[null,null],[null,null]])
})

test('A06 原本と計画の同時不一致は二重計上せず、保留で不合格を取り消さない',t => {
  const {dir,submit} = setup(t)
  submit('macos-xlsm-cells')
  submit('windows-xlsm-cells',{revision:true,margin:true,blocker:'原因確認中'})
  const review = report(dir)
  assert.equal(review.status,'不合格')
  assert.deepEqual(review.pairs[2],{format:'xlsm',change:'cells',original:false,plan:false,status:'不合格'})
  assert.equal(review.deliverables.failed,2)
  assert.equal(review.deliverables.unverified,20)
  for (const row of review.results.filter(r => r.id.endsWith('-xlsm-cells'))) {
    assert.deepEqual(row.failures,['excel 両OSの原本不一致','excel 両OSの更新計画不一致'])
  }
})

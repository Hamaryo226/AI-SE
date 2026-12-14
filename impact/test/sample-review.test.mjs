// Exercise device declarations only in disposable synthetic fixtures.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempDisposableSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { base, release } from '../src/distribution.mjs'
import { digest, read } from '../src/policy.mjs'
import { prepare } from '../office/field-review.mjs'
import { officeSample } from '../office/sample-review.mjs'
import { xlsxInputs } from '../office/preservation.mjs'
import { synchronize } from '../office/synchronization.mjs'
import { pack, unpack, xml } from '../office/package.mjs'

function setup(t,change='cells',windows,macos) {
  const temp = mkdtempDisposableSync(join(tmpdir(),'A06 正解照合-'))
  t.after(() => temp.remove())
  const dir = join(temp.path,'合成専用')
  prepare(dir)
  if (windows) submit(dir,'windows-xlsx-'+change,windows)
  if (macos) submit(dir,'macos-xlsx-'+change,macos)
  return dir
}

function submit(dir,id,variant) {
  const file = join(dir,id+'.json'), sheet = read(file)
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

function review(dir,change='cells') {
  const prior = process.exitCode
  try {
    process.exitCode = undefined
    const result = officeSample([dir,change])
    assert.equal(process.exitCode ?? 0,result.result === '正解一致' ? 0 : 2)
    assert.equal(result.release,release)
    assert.equal(result.deviceVerification,'未確認')
    assert.equal(result.humanAcceptance,'未判定')
    assert.doesNotMatch(JSON.stringify(result),/合成用|架空|未承認|iVBORw0KGgo|合成専用/)
    return result
  } finally {
    process.exitCode = prior
  }
}

function cli(...args) {
  return spawnSync(process.execPath,[join(base,'ai-se.mjs'),'office-sample',...args],{encoding:'utf8'})
}

test('A06 同梱正解表の2組は順序・空白・空の図形指定省略を許容。再点検で証跡を変えない',t => {
  for (const change of ['cells','media']) {
    const dir = setup(t,change,'normal','order')
    const files = () => readdirSync(dir).sort().map(name => [name,digest(readFileSync(join(dir,name)))])
    const before = files()
    const result = review(dir,change)
    assert.equal(result.answerSHA256,digest(readFileSync(join(base,'office/sample-expected.json'))))
    assert.equal(result.result,'正解一致')
    assert.equal(result.review,'保留')
    assert.equal(result.pair.status,'記録充足')
    assert.deepEqual(result.checks.map(c => [c.changed,c.reasons]),[[7,[]],[7,[]]])
    assert.deepEqual(review(dir,change),result)
    assert.deepEqual(files(),before)
  }
})

test('A06 両OSで同じ誤り8組は、原本・計画が両側で一致しても固定正解で不合格',t => {
  const expected = {
    margin:[7,['原本']],
    revision:[7,['更新値','更新結果','シート全体']],
    omit:[4,['指定漏れ','変更セル集合','更新結果','シート全体']],
    extra:[8,['対象外指定','変更セル集合','対象外変更','シート全体']],
    swap:[7,['指定漏れ','対象外指定','変更セル集合','更新結果','対象外変更','シート全体']],
    noop:[6,['更新値','変更セル集合','更新結果','シート全体']],
    caption:[7,['図形・画像計画','図形・画像結果']],
    image:[7,['図形・画像計画','図形・画像結果']]
  }
  for (const [variant,observation] of Object.entries(expected)) {
    const change = ['caption','image'].includes(variant) ? 'media' : 'cells'
    const result = review(setup(t,change,variant,variant),change)
    assert.deepEqual(result.pair,{format:'xlsx',change,original:true,plan:true,status:'記録充足'})
    assert.equal(result.review,'保留')
    assert.equal(result.result,'不合格')
    assert.deepEqual(result.checks.map(c => [c.changed,c.reasons]),[observation,observation])
  }
})

test('A06 同梱例の原本差・計画差・明示的不合格は片側でも残す',t => {
  for (const [variant,original,plan] of [['margin',false,true],['revision',true,false]]) {
    const result = review(setup(t,'cells',variant,'normal'))
    assert.equal(result.result,'不合格')
    assert.equal(result.review,'不合格')
    assert.deepEqual(result.pair,{format:'xlsx',change:'cells',original,plan,status:'不合格'})
    assert.deepEqual(result.checks,[])
  }
  const dir = setup(t,'cells','normal')
  const path = join(dir,'windows-xlsx-cells.json'), sheet = read(path)
  sheet.excel[0].status = '不合格'
  writeFileSync(path,JSON.stringify(sheet))
  assert.equal(review(dir).result,'不合格')
  assert.equal(review(setup(t,'cells','revision')).result,'不合格')
})

test('A06 未測定・模擬・阻害要因ありは保留。他の組では補わない',t => {
  const dir = setup(t,'cells','normal')
  assert.equal(review(dir).result,'保留')
  assert.equal(review(dir).checks.length,1)
  submit(dir,'macos-xlsx-media','normal')
  assert.equal(review(dir,'media').result,'保留')
  submit(dir,'macos-xlsx-cells','normal')
  const path = join(dir,'macos-xlsx-cells.json'), sheet = read(path)
  for (const edit of [{source:'模擬'},{blocker:'要再確認'},{blocker:'　\t'},{blocker:'\u200b'}]) {
    writeFileSync(path,JSON.stringify({...sheet,...edit}))
    const result = review(dir)
    assert.equal(result.result,'保留')
    assert.deepEqual(result.checks.map(c => c.id),['windows-xlsx-cells'])
  }
})

test('A06 正解照合CLIは一致・保留・不合格・入力不整合を区別。値・氏名・パスを診断に含めない',t => {
  const dir = setup(t,'cells','normal','normal')
  for (const [change,status,expected] of [['cells',0,'正解一致'],['media',2,'保留'],['media',2,'不合格']]) {
    if (expected === '不合格') for (const os of ['macos','windows']) submit(dir,os+'-xlsx-media','caption')
    const child = cli(dir,change)
    assert.equal(child.status,status,child.stderr)
    assert.equal(JSON.parse(child.stdout).result,expected)
    assert.doesNotMatch(child.stdout+child.stderr,/合成用|架空|合成専用/)
  }
  for (const args of [[],[dir,'xlsm'],[dir,'media','extra'],['//host/share','cells']]) {
    assert.throws(() => officeSample(args),/^Error: A06 node ai-se.mjs office-sample DIR cells\|media$/)
  }
  const key = 'windows-xlsx-cells-plan.json'
  const ticket = join(dir,'windows-xlsx-cells.json'), sheet = read(ticket)
  writeFileSync(join(dir,key),'SECRET')
  for (const hash of [sheet.sha256[key],digest('SECRET')]) {
    sheet.sha256[key] = hash
    writeFileSync(ticket,JSON.stringify(sheet))
    const child = cli(dir,'cells')
    assert.equal(child.status,1)
    assert.equal(child.stdout,'')
    assert.equal(child.stderr.trim(),'A06 同梱の正解表、対象版、試験票と証跡を確認してください')
  }
})

// Synthetic PDF declarations in a disposable directory. No device observations.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { digest, read } from '../src/policy.mjs'
import { prepare, report } from '../office/field-review.mjs'
import { pdfSample } from './office-fixture.mjs'

function setup(t) {
  const temp = mkdtempDisposableSync(join(tmpdir(),'A06 目視記録-'))
  t.after(() => temp.remove())
  const dir = join(temp.path,'合成')
  prepare(dir)
  function submit(os,body,edit,header) {
    const id = os+'-xlsx-cells'
    const file = join(dir,id+'.json'), sheet = read(file)
    sheet.source = '実機'
    sheet.environment = {osVersion:'合成1',excelVersion:'合成2',powerPointVersion:'合成3'}
    sheet.human = {reviewer:'架空の確認者',at:'2020-01-01T00:00:00.000Z'}
    sheet.blocker = ''
    sheet.pages[0] = {item:1,status:'合格',observation:'合成試験用の図形'}
    sheet.observed.pages = 1
    for (const [suffix,data] of [['witness.txt',(header ?? id)+'\r\n'+body],['print.pdf',pdfSample(1)]]) {
      const key = id+'-'+suffix
      writeFileSync(join(dir,key),data)
      sheet.sha256[key] = digest(data)
    }
    edit?.(sheet)
    writeFileSync(file,JSON.stringify(sheet))
  }
  return {submit,check:() => report(dir)}
}

const hidden = '\u200b\u2060\u200d\ufe0f\u00ad'

test('A06 目視記録の本文に可視文字が必要。IDは正規化せず、原ファイルの指紋を保つ',t => {
  const {submit,check} = setup(t)
  for (const body of [hidden,'\n\t'+hidden+'　','\u200b','\u2060','\ufeff','\u0000確認']) {
    submit('windows',body)
    assert.throws(check,/目視記録の形式/)
  }
  submit('windows','確認A1',undefined,'ｗindows-xlsx-cells')
  assert.throws(check,/目視記録の形式/)
  submit('windows','確認A1',s => {
    s.sha256[s.id+'-witness.txt'] = digest(s.id+'\r\n確認Ａ１')
  })
  assert.throws(check,/SHA-256/)
  submit('windows','確認A1')
  assert.equal(check().deliverables.recorded,1)
})

test('A06 観測結果・目視担当・各環境の不可視文字だけの記入を拒否',t => {
  const {submit,check} = setup(t)
  for (const status of ['合格','不合格']) {
    submit('windows','確認A1',s => Object.assign(s.pages[0],{status,observation:hidden}))
    assert.throws(check,/観測/)
  }
  for (const field of ['osVersion','excelVersion','powerPointVersion','reviewer']) {
    submit('windows','確認A1',s => {
      const record = field === 'reviewer' ? s.human : s.environment
      record[field] = hidden
    })
    assert.throws(check,/環境・目視担当者/)
  }
})

test('A06 別OSの目視本文は全半角・不可視文字・空白だけを変えても重複。別の値は維持',t => {
  const {submit,check} = setup(t)
  submit('windows','確認A1')
  for (const body of ['確認Ａ１','確'+hidden+'認A1','確 認A1','　確\n認\tＡ'+hidden+'１']) {
    submit('macos',body)
    assert.throws(check,/目視記録の形式・重複/)
  }
  submit('macos','確認Ａ２')
  const result = check()
  assert.equal(result.deliverables.recorded,2)
  assert.equal(result.humanAcceptance,'未判定')
  assert.equal(result.status,'保留')
})

test('A06 阻害要因が空白や不可視文字でも加点せず、不合格は維持。空文字で解除',t => {
  const {submit,check} = setup(t)
  for (const blocker of ['再確認待ち','　\t',hidden]) {
    submit('windows','確認A1',s => { s.blocker = blocker })
    const result = check()
    assert.equal(result.results[0].blocked,true)
    assert.equal(result.results[0].items.pages,'未検証')
    assert.equal(result.deliverables.recorded,0)
  }
  submit('windows','確認A1',s => {
    s.blocker = hidden
    s.pages[0].status = '不合格'
  })
  assert.equal(check().deliverables.failed,1)
  submit('windows','確認A1')
  assert.equal(check().deliverables.recorded,1)
})

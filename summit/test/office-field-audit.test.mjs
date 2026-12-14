// Invented declarations exercise the offline checker only. No field evidence is saved.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepare, report } from '../office/field-review.mjs'
import { digest, pack, unpack, xml } from '../office/package.mjs'
import { pdfSample } from './office-fixture.mjs'

const deck = readFileSync(new URL('../office/examples/membership/briefing.pptx',import.meta.url))

test('A06 計画と両OSの8票はいずれも欠測・空ファイルを拒否し分母を減らさない',t => {
  const folder = mkdtempDisposableSync(join(tmpdir(),'A06-'))
  t.after(() => folder.remove())
  const dir = join(folder.path,'欠測')
  const ids = prepare(dir)
  const before = report(dir)
  assert.equal(before.deliverables.total,24)
  for (const id of ['plan',...ids]) {
    const path = join(dir,id+'.json'), saved = readFileSync(path)
    unlinkSync(path)
    assert.throws(() => report(dir),/A06/,id)
    writeFileSync(path,'')
    assert.throws(() => report(dir),/A06/,id)
    writeFileSync(path,saved)
  }
  assert.deepEqual(report(dir),before)
})

function fixture(t,group) {
  const folder = mkdtempDisposableSync(join(tmpdir(),'A06-'))
  t.after(() => folder.remove())
  const dir = join(folder.path,'監査')
  const ids = prepare(dir,2,3)
  const sheets = ids.map(id => JSON.parse(readFileSync(join(dir,id+'.json'))))
  return (data,blocker='',failed=false) => {
    for (const sheet of sheets) {
      const { id } = sheet
      sheet.source = '実機'
      sheet.environment = {osVersion:'試験1',excelVersion:'試験2',powerPointVersion:'試験3'}
      sheet.human = {reviewer:'試験用',at:'2020-01-01T00:00:00.000Z'}
      sheet.observed[group] = sheet.expected[group]
      sheet.blocker = blocker
      for (const row of sheet[group]) {
        row.status = failed && row.item === 1 ? '不合格' : '合格'
        row.observation = '架空の観測 '+row.item
      }
      function attach(name,bytes) {
        const key = id+'-'+name
        sheet.sha256[key] = digest(bytes)
        writeFileSync(join(dir,key),bytes)
      }
      attach('witness.txt',id+'\n試験専用 '+id)
      attach(group === 'pages' ? 'print.pdf' : 'briefing.pptx',data)
      writeFileSync(join(dir,id+'.json'),JSON.stringify(sheet))
    }
    return report(dir)
  }
}

test('A06 PDFのページ欠落・超過・ページ参照の重複・本文の欠落を拒否',t => {
  const review = fixture(t,'pages')
  assert.equal(review(pdfSample()).deliverables.recorded,8)
  assert.throws(() => review('%PDF-1.5\n%%EOF'),/PDF/)
  assert.throws(() => review(pdfSample(1)),/PDF/)
  assert.throws(() => review(pdfSample(3)),/PDF/)
  // Keep byte offsets intact so each mutation isolates one inconsistency.
  const valid = pdfSample().toString('ascii')
  for (const [before,after] of [
    ['/Count 2','/Count 1'],
    ['/Kids [3 0 R 5 0 R]','/Kids [3 0 R 3 0 R]'],
    ['/Contents 4 0 R','/Contents 2 0 R']
  ]) {
    const changed = valid.replace(before,after)
    assert.notEqual(changed,valid)
    assert.equal(changed.length,valid.length)
    assert.throws(() => review(changed),/PDF/,before)
  }
})

test('A06 PowerPointはファイル数が合ってもXMLの空・途中切れ・参照漏れ・重複・非表示を拒否',t => {
  const review = fixture(t,'slides')
  assert.equal(review(deck).deliverables.recorded,8)
  for (const [path,edit] of [
    ['ppt/presentation.xml',() => ''],
    ['ppt/presentation.xml',s => s.split('</p:sldIdLst>')[0]+'</p:sldIdLst>'],
    ['ppt/presentation.xml',s => s.replace(/<p:sldId [^>]+>/,'')],
    ['ppt/presentation.xml',s => s.replace('id="257"','id="256"')],
    ['ppt/_rels/presentation.xml.rels',s => s.replace('</Relationships>','')],
    ['ppt/_rels/presentation.xml.rels',s => s.replace('slides/slide3.xml','slides/slide2.xml')],
    ['ppt/slides/slide1.xml',s => s.replace('<p:sld ','<p:sld show="0" ')],
    ['ppt/slides/slide1.xml',s => s.split('</a:t>')[0]+'</a:t>'],
    ['ppt/slides/slide3.xml',() => '']
  ]) {
    const parts = unpack(deck)
    const before = xml(parts,path), after = edit(before)
    assert.notEqual(before,after)
    parts.set(path,Buffer.from(after))
    assert.throws(() => review(pack(parts)),/PowerPoint/,path)
  }
})

test('A06 両OSの全8票に保留理由があれば記録充足率に加算しない',t => {
  const review = fixture(t,'slides')
  const result = review(deck,'表示確認のやり直し待ち')
  assert.equal(result.status,'保留')
  assert.equal(result.readyForReview,false)
  assert.equal(result.deliverables.recorded,0)
  assert.equal(result.deliverables.unverified,24)
  assert.equal(result.deliverables.percent,0)
  const failed = review(deck,'再試験待ち',true)
  assert.equal(failed.status,'不合格')
  assert.equal(failed.deliverables.failed,8)
  assert.equal(failed.deliverables.unverified,16)
})

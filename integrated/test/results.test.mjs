import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildResults } from '../office/results.mjs'
import { extract } from '../office/documents.mjs'
import { digest, unpack } from '../office/package.mjs'

const read = file => readFileSync(new URL('../' + file, import.meta.url))
const artifact = name => read('office/examples/results/' + name)
const book = artifact('results.xlsx')
const report = JSON.parse(artifact('report.json'))
const data = JSON.parse(read('lab/evidence.json'))
const stories = JSON.parse(read('lab/stories.json'))
const cells = Array.from({length:11},(_,i)=>['B','C','D','E'].map(col=>col+(8+i))).flat()
const summary = extract(book,'xl/worksheets/sheet1.xml',['B5', ...cells])
const actions = extract(book,'xl/worksheets/sheet2.xml',['B5', ...cells])

test('A10 試験結果表の2シートが11件の証跡、未確認事項、引き継ぎ先を保持する', () => {
  assert.equal(report.trace.length, 11)
  assert.equal(report.humanAcceptance, 'not-assessed')
  assert.match(summary.B5, /合成データ.*11件.*受入は未完了/)
  assert.match(actions.B5, /最終承認は未実施/)
  for (const [i, step] of data.steps.entries()) {
    const ref = report.trace[i], row = 8+i
    assert.equal(ref.row, row)
    assert.equal(ref.pointer, '/steps/' + i)
    assert.equal(ref.story, step.story)
    assert.equal(ref.test, step.test)
    assert.equal(summary['B'+row], step.test)
    assert.equal(actions['B'+row], step.test)
    assert.equal(actions['C'+row].split('\n')[0],ref.requirement)
    assert.equal(summary['C'+row].replaceAll('\n',''),step.title)
    assert.equal(summary['E'+row],stories[step.story].unverified)
    assert.equal(actions['D'+row],stories[step.story].unverified)
    assert.equal(actions['E'+row],stories[step.story].handoff)
    assert.ok(summary['D'+row].trim() && !summary['D'+row].includes('差し込み'))
  }
})

test('A10 会員番号・保留・移行金額・計時の照合', () => {
  assert.match(summary.D10,/00001234 を 000000001234.*\n5件中、送信候補は4件、旧番号のない1件は保留/)
  assert.match(summary.D14,/4件、15,604円.*\n1円の差異を検出/)
  for (const field of ['scanMs','indexMs']) {
    const values = data.timings.flatMap(t=>t[field]).sort((x,y)=>x-y)
    assert.equal(values.length,15)
    assert.ok(summary.D16.includes(values[7].toFixed(3) + 'ミリ秒'))
  }
})

test('A10 原本と入力のハッシュを確認し実製品なしで全ブック部品を再現する', () => {
  const {output,report:rerun} = buildResults()
  assert.deepEqual(report.inputs,rerun.inputs)
  assert.deepEqual(report.trace,rerun.trace)
  assert.equal(report.xlsxSHA256,digest(book))
  assert.equal(report.pdfSHA256,digest(artifact('results.pdf')))
  assert.deepEqual(unpack(book),unpack(output))
})

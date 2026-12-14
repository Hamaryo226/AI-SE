import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verifyPdfPages } from '../office/pdf-pages.mjs'
import { pdfSample } from './office-fixture.mjs'

// Preserve xref offsets so failures exercise the intended structure.
function alter(before,after) {
  const data = pdfSample()
  const at = data.indexOf(before)
  assert.ok(at >= 0 && after.length <= before.length,before+' → '+after)
  data.write(after.padEnd(before.length),at,'ascii')
  return data
}

test('A06 PDFのclassic xref、間接Length、Contents配列、全ページと予定数を照合', () => {
  for (const [pdf,count] of [
    [pdfSample(1),1], [pdfSample(),2], [pdfSample(20),20],
    [alter('/Resources <<>> /Contents 4 0 R','/Resources<<>>/Contents[4 0 R]'),2],
    [readFileSync(new URL('../office/examples/membership/impact.pdf',import.meta.url)),1],
    [readFileSync(new URL('../office/examples/results/results.pdf',import.meta.url)),2]
  ]) {
    assert.equal(verifyPdfPages(pdf,count),true)
    assert.equal(verifyPdfPages(pdf,count+1),false)
  }
  for (const n of [0,-1,'2',null,NaN,1.5]) assert.equal(verifyPdfPages(pdfSample(),n),false)
})

test('A06 PDFのカタログ・親子関係・ページ数・重複参照・循環・孤立を検出', () => {
  for (const edit of [
    ['/Root 1 0 R','/Root 2 0 R'], ['/Catalog','/Pages'], ['/Pages 2 0 R','/Pages 3 0 R'],
    ['/Count 2','/Count 1'], ['/Parent 2 0 R','/Parent 1 0 R'],
    ['[3 0 R 5 0 R]','[3 0 R 3 0 R]'], ['[3 0 R 5 0 R]','[3 0 R 2 0 R]'],
    ['/Type /Page /Parent','/Type /Fake /Parent'], ['/MediaBox [0 0 612 1200]','/Type /Page'],
    ['/Contents 4 0 R','/Contents 9 0 R'], ['/Contents 4 0 R','/Contents 3 0 R'],
    ['/Contents 4 0 R','/Contents []'], ['/Contents 4 0 R','(/Contents)']
  ]) assert.equal(verifyPdfPages(alter(...edit),2),false,edit[1])
  const orphan = alter('/Count 2 /Kids [3 0 R 5 0 R]','/Count 1 /Kids [3 0 R]')
  assert.equal(verifyPdfPages(orphan,1),false)
})

test('A06 PDFの外見だけの擬似ファイル、破損した参照表・ストリーム、未対応の追記を拒否', () => {
  const streamLength = pdfSample().toString().match(/\/Length \d+/)[0]
  for (const bytes of [
    Buffer.from('%PDF-1.7\n/Type /Page\n/Type /Page\n%%EOF'),
    pdfSample().subarray(0,-7), Buffer.concat([pdfSample(),pdfSample()]),
    alter('0000000009 00000 n','0000000010 00000 n'), alter('2 0 obj','3 0 obj'),
    alter('/Size 7','/Size 8'), alter('xref\n0 7','xref\n0 6'), alter('startxref','startfake'),
    alter(streamLength,'/Length 0'), alter(streamLength,'/Length 90'),
    alter('endstream','badstream'), alter('stream\n10','STREAM\n10')
  ]) assert.equal(verifyPdfPages(bytes,2),false)
  for (const key of ['/Prev 1','/XRefStm 1','/Encrypt 1 0 R','/Root 1 0 R']) {
    const changed = pdfSample().toString().replace('/Root 1 0 R','/Root 1 0 R '+key)
    assert.equal(verifyPdfPages(Buffer.from(changed),2),false)
  }
})

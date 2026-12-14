import {test} from 'node:test'
import assert from 'node:assert/strict'
import {oracle} from '../oracle.mjs'
import {raw,json,utf} from '../dispatch.mjs'
import {layout,aggregate} from '../report.mjs'

const exam=utf(raw('task/exam.md'))
test('業務表から両時点の配分と変更行を再計算',()=>{
  assert.deepEqual(oracle(exam),json('task/key'))
  assert.throws(()=>oracle(exam.replace('A2 の乙','A1 の乙')))
  assert.throws(()=>oracle(exam.replace('|B7|','|B6|')))
})
test('一括引当で非連続の同注文に対象外があれば対立より優先、他社は独立',()=>{
  const table=exam.replace('|B3|Q|茶|1|可|可|','|B3|Q|茶|1|否|否|')
  const {a,b}=oracle(table)
  assert.deepEqual(a,json('task/key').a)
  for(const arr of [b.before,b.after])for(const i of [2,7])assert.equal(arr[i],'no')
})
test('訂正がなければ空配列、備考は配分に影響しない',()=>{
  const t=exam.replace('|A2|特急|英|3|可|否|','|A2|特急|英|3|可|可|').replace('|B1|R|白|3|','|B1|R|白|1|')
  for(const result of Object.values(oracle(t)))assert.deepEqual(result.changed,[])
  assert.deepEqual(oracle(exam.replace('早め希望','全件対象外')),json('task/key'))
})
test('本文と審査メモの字数境界を分離し、重複欄を拒否',()=>{
  const s='---\nname: abc\ndescription: 用途\n---\n'+'🌱'.repeat(2500)
  const note='あ'.repeat(1000)
  assert(layout(s,note).format)
  assert(!layout(s+'\n',note).format)
  assert(!layout(s,note+'\n').format)
  assert(!layout(s.replace('description','name'),note).format)
})
test('無効回答を分母から除かず、全欠測は0件に見せない。反復は対で数える',()=>{
  const rows=json('plan').jobs.filter(j=>j.task!=='amend').map(j=>({...j,
    format:j.arm!=='N',exact:j.arm!=='N'&&(j.repeat===2||j.trial===2),quality:false,
    inspection:j.arm==='N'?{unknown:36,wrongGo:null}:{unknown:0,wrongGo:0},different:0,falseGo:0,deltaError:0,deltaConflict:0,disagree:[]}))
  const summary=aggregate(rows)
  for(const record of summary){
    assert.equal(record.answers,6)
    assert.equal(record.pairs,record.arm==='N'?0:1)
    assert.equal(record.exact,record.arm==='N'?0:4)
    assert.equal(record.falseGo,record.arm==='N'?null:0)
  }
})

import {inspectLabels,score} from '../score.mjs'
import {checkedSupplement} from '../dispatch.mjs'
test('補足の長さを配布でも検査',()=>{
  assert.throws(()=>checkedSupplement('  \n'))
  assert.throws(()=>checkedSupplement('🌸'.repeat(801)))
  assert.equal(checkedSupplement('🌸'.repeat(800)).length,1600)
})
test('書式不正であっても誤goが判読できる箇所と不明箇所を分離',()=>{
  const key=json('task/key'),doc=structuredClone(key)
  doc.a.note='あ'.repeat(401)
  doc.b.note='案'
  doc.a.before[1]='go'
  const bytes=()=>Buffer.from(JSON.stringify(doc))
  assert(!score(bytes(),key).format)
  assert.deepEqual(inspectLabels(bytes(),key),{readable:36,unknown:0,wrongGo:1})
  doc.a.after.shift()
  assert.deepEqual(inspectLabels(bytes(),key),{readable:27,unknown:9,wrongGo:1})
  assert.deepEqual(inspectLabels(Buffer.from('{"a":1,"a":2}'),key),{readable:0,unknown:36,wrongGo:null})
})

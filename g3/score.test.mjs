import test from 'node:test'
import assert from 'node:assert/strict'
import {checkAnswer,read} from './score.mjs'
import {keys} from './keys.mjs'

const k=keys()
test('固定正解と別計算、誤規則の感度',()=>{
  assert.deepEqual(k,JSON.parse(read('evidence/keys.json')))
  assert.equal(new Set(k.meterFaults.map(x=>x.change)).size,21)
  assert.equal(new Set(k.folioFaults.map(x=>x.name)).size,10)
  for(const v of k.meterFaults) assert.ok(v.different.length)
  for(const v of k.folioFaults) assert.ok(v.original.length)
})
for(const [name,rows] of Object.entries({request:k.meter,...Object.fromEntries(k.extra.map(x=>[x.id,x.expected])),folio:k.first,change:k.second})){
  test(name+' の全行で欠落・重複・順序・余分な欄・型の違いを検出',()=>{
    const field=rows[0].id?'id':'c'
    const check=a=>checkAnswer(JSON.stringify(a),rows,field).ok
    assert.ok(check(rows))
    for(const [i,r] of rows.entries()){
      assert.ok(!check(rows.toSpliced(i,1)))
      assert.ok(!check(rows.toSpliced(i,0,r)))
      const j=(i+1)%rows.length
      assert.ok(!check(rows.with(i,rows[j]).with(j,r)))
      assert.ok(!check(rows.with(i,{...r,note:'x'})))
      for(const key of Object.keys(r)) assert.ok(!check(rows.with(i,{...r,[key]:false})))
    }
    assert.throws(()=>checkAnswer('[{"id":"A","id":"B"}]',rows,field))
    assert.throws(()=>checkAnswer('注記'+JSON.stringify(rows),rows,field))
  })
}

import {panel} from './panel.mjs'
import {meterControls} from './meter-controls.mjs'
import {folioControls} from './folio-controls.mjs'

test('審査票の欠測・重複・不一致・両者否決は合格しない',()=>{
  const a=JSON.parse(read('review/one.json')),b=JSON.parse(read('review/two.json'))
  assert.equal(panel(a,b).all,true)
  assert.throws(()=>panel(a,b.slice(1)))
  assert.throws(()=>panel(a,a.with(1,a[0])))
  for(const [i,item] of a.entries()){
    for(const ok of [null,false]){
      const altered=a.with(i,{...item,ok})
      assert.equal(panel(altered,b).all,false)
      assert.equal(panel(altered,altered).all,false)
    }
  }
})
test('各稿の誤規則を識別し、識別不能な条件も残す',()=>{
  const meters=meterControls(),folios=folioControls()
  assert.deepEqual(meters.filter(c=>!c.distinguishable).map(c=>c.caseId),['D1-M4a','D2-C0','D2-F100','D3-4a'])
  for(const i of [1,2,3]){
    assert.ok(meters.some(c=>c.caseId.startsWith('D'+i)&&c.distinguishable))
    assert.ok(folios.some(c=>c.id.startsWith('F'+i)&&c.phases.some(p=>p.differences.length)))
  }
})

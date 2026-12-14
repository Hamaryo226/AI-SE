import assert from 'node:assert/strict'
import test from 'node:test'
import {assess,suites} from '../security.mjs'
const sheets=suites()
const row=(s,id)=>assess(s).rows.find(r=>r.id===id)
test('合成220件の観測を重複計上せず、不足する根拠を特定',()=>{
  const {rows}=assess(sheets)
  assert.equal(rows.flatMap(r=>r.evidence.checks).length,220)
  assert.deepEqual(rows.filter(r=>r.ok===null).map(r=>r.id),['SEC-002','SEC-003','SEC-010','SEC-013','SEC-053','SEC-056'])
  assert.equal(rows.filter(r=>r.ok===true).length,52)
  assert.equal(row(sheets,'SEC-053').evidence.missing.length,1)
})
test('規約の不一致と競合を単なる署名不一致から区別',()=>{
  for(const [name,id] of [['unresolved-conflict','SEC-019'],['changed-policy','SEC-018']]){
    const bad=structuredClone(sheets)
    bad['hook-assurance'].requests.find(r=>r.id===name).reason='署名不一致'
    assert.equal(row(bad,id).ok,false)
  }
})
test('許可を全拒否、禁止操作を処理した場合をそれぞれ検出',()=>{
  const bad=structuredClone(sheets)
  const ops=bad['transfer-check'].results
  for(const r of ops)if(r.expected==='verified')Object.assign(r,{decision:'deny',received:0})
  assert.equal(row(bad,'SEC-020').ok,false)
  ops.find(r=>r.id==='no-proxy').received=1
  assert.equal(row(bad,'SEC-021').ok,false)
})
test('欠測やIDの重複、旧版混入を拒否し、実機待ちでも合成失敗は残す',()=>{
  const missing=structuredClone(sheets)
  missing['install-check'].trials[1].results.pop()
  assert.throws(()=>assess(missing))
  const bad=structuredClone(sheets)
  const h=bad['hook-coverage']
  const cases=h.synthetic[1].rows
  cases.find(r=>r.id==='untrusted-deny').started=1
  assert.equal(row(bad,'SEC-053').ok,false)
  cases[1].id=cases[0].id
  assert.throws(()=>assess(bad))
  const old=structuredClone(sheets)
  old['hook-assurance'].release='0.15.0'
  assert.throws(()=>assess(old))
})

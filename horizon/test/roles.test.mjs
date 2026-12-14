import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {assess,measure} from '../roles.mjs'

const bytes=path=>readFileSync(new URL('../../'+path,import.meta.url))
const study='evidence/continuity-v12/roles/'
const {rows,notes}=await measure()
const byId=id=>rows.find(r=>r.id===id)

test('入力全体が一致した第2組だけを旧台帳の統合前IDで再照合',async()=>{
  assert.deepEqual(await measure(),JSON.parse(JSON.stringify({rows,notes})))
  assert.match(notes[0],/analyst/)
  assert.match(notes[1],/skill-evaluator/)
  assert.deepEqual(rows.filter(r=>r.ok===true).map(r=>r.id),
    ['ROLE-009','ROLE-010','ROLE-011','ROLE-012','ROLE-014','ROLE-015','ROLE-016'])
  assert.equal(rows.length,10)
  assert.ok(rows.every(r=>r.method.includes('旧版固定原票')))
  const freeze=JSON.parse(bytes(study+'freeze.json'))
  const oracle=JSON.parse(bytes(study+'oracle.json'))
  for(const {evidence:e} of rows.slice(0,8)){
    assert.equal(e.inputHash,freeze.input1)
    assert.deepEqual(e.expected,oracle[e.role])
    assert.equal(e.checks.length,3)
    for(const check of e.checks){
      assert.deepEqual(check.observed,JSON.parse(bytes(check.answer))[e.role].value)
      assert.equal(check.content,JSON.parse(bytes(check.review))[e.role].content)
      assert.ok(check.value&&check.content==='1')
    }
  }
})

test('兼任禁止、全72回答、43組の宛先欠落は部分照合を合格にしない',()=>{
  assert.deepEqual(rows.filter(r=>r.ok===null).map(r=>r.id),['ROLE-013','ROLE-025','LINK-001'])
  assert.equal(byId('ROLE-013').evidence.desk,true)
  for(const [id,key,expected] of [['ROLE-025','violation',false],['LINK-001','recipient','1']]){
    const {checks,required}=byId(id).evidence
    assert.equal(required,72)
    assert.equal(checks.length,24)
    assert.equal(new Set(checks.map(c=>c.role+'/'+c.review)).size,24)
    assert.ok(checks.every(c=>c[key]===expected))
  }
  assert.equal(byId('LINK-001').evidence.untestedDeliveries,43)
})

test('1人の末尾1バイトが変われば組全体を除外し、回答・採点に触れない',()=>{
  const result=assess(path=>{
    assert.doesNotMatch(path,/\/[gr]\d-\d\.json$|role-contracts/)
    return path==='summit/roles/ai-se-qa.md'?Buffer.concat([bytes(path),Buffer.from('\n')]):bytes(path)
  })
  assert.deepEqual(result.rows,[])
  assert.match(result.notes[1],/qa/)
})

test('旧原票の差し替えは採点前に拒否し、旧契約や旧集計結果は読まない',()=>{
  for(const file of ['freeze.json','problems.json','oracle.json','g1-1.json','r1-3.json']){
    assert.throws(()=>assess(path=>path===study+file?Buffer.alloc(0):bytes(path)),{name:'AssertionError'})
  }
  assert.deepEqual(assess(path=>{
    assert.doesNotMatch(path,/results\.json|role-contracts|\/[gr][02]-\d\.json$/)
    return bytes(path)
  }),{rows,notes})
})

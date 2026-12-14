import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { read } from '../src/policy.mjs'
import { validate, summarize } from '../tools/delivery-quality.mjs'

const file = path => new URL('../'+path,import.meta.url)
const catalog = read(file('office/quality-catalog.json'))
const archived = read(file('evidence/runtime-v15/delivery-quality.json'))
const observations = () => Object.entries(catalog.tests).map(([ref,test]) => ({...test,status:archived.tests[ref]}))

test('A06 台帳の試験別記録を逆順で再集計しても同一、実機・目視の合格は付与しない', () => {
  const result = summarize(catalog,observations().reverse())
  assert.equal(JSON.stringify(result,null,2)+'\n',readFileSync(file('evidence/runtime-v15/delivery-quality.json'),'utf8'))
  assert.equal(result.count+result.gap,150)
  assert.equal(result.count,Object.values(result.totals).reduce((a,b)=>a+b))
  assert.equal(result.acceptance,'保留')
  assert.ok(result.groups.every(g=>g.fieldStatus==='未検証' && g.fieldRequirement.trim()))
  for (const {file:path} of Object.values(catalog.tests)) assert.ok(readFileSync(file(path)).length)
})

test('A06 空台帳、同一ID、別名で同じ欠陥・期待と観測、必要条件の欠落を拒否', () => {
  for (const change of [
    c => c.groups=[],
    c => c.groups[0].fieldRequirement=' ',
    (c,a,b) => b.id=a.id,
    (c,a,b) => b.defect='　'+a.defect,
    (c,a,b) => Object.assign(b,{expected:a.expected,observe:a.observe}),
    (c,a) => a.severity='',
    (c,a) => a.observe=''
  ]) {
    const copy = structuredClone(catalog)
    change(copy,...copy.groups[0].items)
    assert.throws(()=>validate(copy))
  }
})

test('A06 試験・保全記録の参照切れ、試験結果の欠測と二重加算を拒否', () => {
  for (const change of [
    c => c.tests.O1.file='test/missing.test.mjs',
    c => c.tests.O1.name='A06 旧名称',
    c => c.tests.O1=c.tests.O2,
    c => c.groups[0].items[0].tests=['Z99'],
    c => c.groups[0].items[0].tests=['R5','R5'],
    c => c.groups.flatMap(g=>g.items).find(i=>i.probes).probes[0]='missing'
  ]) {
    const copy = structuredClone(catalog)
    change(copy)
    assert.throws(()=>summarize(copy,observations()))
  }
  const rows = observations()
  assert.throws(()=>summarize(catalog,rows.slice(1)),/試験結果なし/)
  assert.throws(()=>summarize(catalog,[...rows,rows[0]]),/重複/)
  const partial = read(file('evidence/preservation.json'))
  for (const book of partial.books) for (const row of book.cases) row.detected=row.detected.filter(p=>p!=='formula')
  assert.throws(()=>validate(catalog,partial),/保全記録/)
})

test('A06 参照試験の未検証を合格に入れず、重大な失敗があれば差し戻す', () => {
  const rows = observations()
  const set = (ref,status) => { rows.find(row=>row.name===catalog.tests[ref].name).status=status }
  set('R5','未検証')
  const partial = summarize(catalog,rows)
  assert.equal(partial.totals.未検証,1)
  assert.equal(partial.totals.合格,partial.count-1)
  assert.ok(partial.retry)
  set('C5','不合格')
  const failed = summarize(catalog,rows)
  assert.equal(failed.acceptance,'差し戻し')
  assert.ok(failed.criticalFailures.includes('sheet'))
  assert.equal(failed.totals.未検証,0)
  assert.equal(failed.totals.不合格,failed.criticalFailures.length)
})

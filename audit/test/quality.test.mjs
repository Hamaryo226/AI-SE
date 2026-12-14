import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {quality,combineVotes,deliveryReport} from '../quality.mjs'

const target=resolve(process.env.AI_SE_TARGET??process.cwd())
const data=path=>JSON.parse(readFileSync(join(target,path+'.json')))
const result=quality(target)

test('品質監査　通常版の1,600件と審査候補・納品物の追試を分け、重大不合格を維持',()=>{
  const {portfolio,proposals}=result
  assert.equal(portfolio.rows.length,15)
  assert.equal(portfolio.returned,15)
  assert.equal(portfolio.critical,125)
  assert.deepEqual(portfolio.factory,{pass:114,fail:36,pending:50})
  assert.deepEqual(portfolio.total,{pass:811,fail:672,pending:117})
  assert.deepEqual(portfolio.document,{pass:220,fail:671,pending:69})
  assert.deepEqual(portfolio.runtimeChanges.map(x=>x.path),['tools/portfolio.mjs'])
  assert.deepEqual(proposals.total,{pass:719,fail:196,pending:45})
  assert.deepEqual(proposals.followup,{name:'ai-se-deliverables',pass:59,fail:3,pending:2})
  assert.deepEqual(proposals.regressions.slice().sort(),['E03',...Array(9).fill('H02')])
  assert.equal(result.publicationApproved,false)
})

test('品質監査　目標・項目・判定の反復・障害件数を区別して合計の水増しを防止',()=>{
  assert.equal(result.target,3420)
  assert.equal(result.sharedApplicationsBeyondFirst,1008)
  assert.equal(result.unlistedAtLeast,1721)
  assert.equal(result.independentCount,null)
  assert.equal(result.independentPassRate,null)
  assert.deepEqual(result.areas.map(a=>a.listed),[200,1400,null,null,null,null,null,99])
  assert.deepEqual(result.portfolio.desk,{mismatches:10,failedGroups:1})
  assert.equal(result.observations.hooks.observations,57)
  assert.equal(result.observations.hooks.localNegative.prevented,0)
  assert.deepEqual(result.observations.roleStudy.missed,['analyst'])
  assert.equal(result.delivery.tests,52)
})

test('品質監査　採点者の不一致と証拠不足は未検証。範囲外や列ずれを拒否',()=>{
  const left={marks:Array.from({length:8},()=>Array(8).fill(1)),note:'試験用'.repeat(12)}
  const right=structuredClone(left)
  left.marks[0].splice(0,4,0,-1,1,0)
  right.marks[0][3]=0
  assert.deepEqual(combineVotes(left,right,1).slice(0,4),[null,null,true,false])
  for(const value of [2,-2,0.5,'0',true,null]){
    right.marks[0][0]=value
    assert.throws(()=>combineVotes(left,right,1))
  }
  right.marks[0].shift()
  right.marks[1].push(0)
  assert.throws(()=>combineVotes(left,right,1))
})

test('品質監査　納品台帳の重複・孤立・原試験の未測定・実機合格への振替を拒否',()=>{
  for(const change of [
    (c,r)=>r.groups[0].fieldStatus='合格',
    (c,r)=>r.tests.O1='未検証',
    (c,r)=>delete r.groups[0].results.sheet,
    (c,r)=>c.groups[0].items[0].id=c.groups[1].items[0].id,
    (c,r)=>c.groups[0].items[0].defect=' '+c.groups[1].items[0].defect
  ]){
    const c=data('office/quality-catalog'),r=data('evidence/runtime-v15/delivery-quality')
    change(c,r)
    assert.throws(()=>deliveryReport(c,r))
  }
})

test('品質監査　ローカル記録のすり替えを版と試験数が同じでも拒否',t=>{
  const tmp=mkdtempDisposableSync(join(tmpdir(),'品質 監査-'))
  t.after(()=>tmp.remove())
  mkdirSync(join(tmp.path,'evidence'))
  const old=data('evidence/local')
  old.sha256['evidence/portfolio-v10/summary.json']='1'.repeat(64)
  writeFileSync(join(tmp.path,'evidence/local.json'),JSON.stringify(old,null,2)+'\n')
  assert.throws(()=>quality(tmp.path),/evidence\/local.json/)
})

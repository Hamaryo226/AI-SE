import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import {assemble} from '../ledger.mjs'
import {table} from '../table.mjs'
import {combine} from '../../coverage/skills.mjs'

const result=JSON.parse(fs.readFileSync('computed.json'))
const {summary,rows}=result
const find=id=>rows.find(r=>r.id===id)
const read=k=>JSON.parse(fs.readFileSync(k))
const observations=read('horizon/evidence/observations.json')
test('旧版903種類を現行で再集計し、設計不足と未検証を区別',()=>{
  assert.deepEqual(assemble(observations),result)
  assert.deepEqual(summary.total,{goal:3420,designed:903,pass:833,fail:0,pending:70,excluded:0,gap:2517})
  assert.deepEqual(summary.group.map(g=>g.pending),[7,0,21,13,8,1,9,11])
  assert.equal(summary.publicationApproved,false)
  assert.equal(summary.fieldUnverified,66)
  assert.equal(summary.officeUnverified,24)
})
test('全908行の旧判定と新しい根拠を照合し、旧参照だけの項目は保留',()=>{
  const all=rows.flatMap(row=>[row,...(row.also??[]).map(x=>x.row)])
  assert.equal(new Set(all.map(r=>r.id)).size,908)
  const files=new Map()
  const resolve=ref=>{
    const [path,pointer]=ref.split('#/')
    if(!files.has(path))files.set(path,read(path))
    return pointer.split('/').reduce((a,k)=>a[k],files.get(path))
  }
  for(const r of all){
    const previous=resolve(r.history.ref)
    assert.equal(previous.id,r.id)
    assert.equal(r.history.ok,previous.also?previous.primaryResult:previous.ok)
    const current=r.also?r.primaryResult:r.ok
    if(r.source==='現行の根拠待ち'){
      assert.equal(current,null)
      assert.deepEqual(r.refs,[r.history.ref])
    }else if(r.id.startsWith('SK-')){
      assert.equal(current,combine(r.refs.map(ref=>resolve(ref).ok)))
    }else{
      assert.equal(r.refs.length,1)
      const sample=resolve(r.refs[0])
      assert.equal(sample.id,r.id)
      assert.equal(current,sample.ok,r.id)
      assert.equal(r.scope,sample.method)
    }
  }
  assert.equal(all.filter(r=>r.source==='現行の根拠待ち').length,54)
})
test('主・副の片方だけに根拠がある場合は統合で合格にしない',()=>{
  const merged=rows.filter(r=>r.also)
  assert.equal(merged.length,5)
  for(const r of merged)assert.equal(r.ok,combine([r.primaryResult,...r.also.map(x=>x.row.ok)]))
  assert.deepEqual(merged.filter(r=>r.ok===null).map(r=>r.id),['SEC-006','SEC-008','SPR-005'])
  assert.equal(find('SPR-005').primaryResult,true)
  assert.equal(find('SEC-008').primaryResult,null)
})
test('旧不合格4件中、現行で再現した差分検出2件だけが合格',()=>{
  assert.deepEqual(summary.oldFailures.map(x=>[x.id,x.current]),[
    ['ROLE-004',null],['SEC-053',null],['DOC-pair-original',true],['DOC-pair-plan',true]
  ])
  assert.equal(find('SEC-056').ok,null)
})
test('同一件数での証跡差替え、正誤反転、重複、別区分への付け替え、欠落を拒否',()=>{
  for(const edit of [
    s=>s.sprint.rows.reverse(),
    s=>s.delivery.rows[0].ok=false,
    s=>s.roles.rows.push(s.roles.rows[0]),
    s=>s.security.rows.push(s.delivery.rows.pop()),
    s=>s.sprint.rows.pop()
  ]){
    const changed=structuredClone(observations)
    edit(changed)
    assert.throws(()=>assemble(changed))
  }
})
test('CSVに判定・不足理由と旧参照を残し、全角の数式や改行を拒否',()=>{
  const text=table(result)
  assert.ok(text.startsWith('\uFEFF'))
  assert.equal(text.trimEnd().split('\r\n').length,904)
  assert.ok(text.includes('ROLE-008 未検証'))
  const bad=structuredClone(result)
  for(const v of ['　＝SUM(1)','+2','＠値','分\n割']){
    bad.rows[0].check=v
    assert.throws(()=>table(bad))
  }
})

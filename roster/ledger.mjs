import assert from 'node:assert/strict'
import {digest} from '../summit/src/policy.mjs'
import {data,roles} from './input.mjs'
import {combine,observe} from './desk.mjs'
const old=data('../revisit/results').summary
const ledger=data('../revisit/ledger')
const hash=v=>digest(JSON.stringify(v))
assert.equal(hash(ledger),old.ledgerHash)
const list=(n,f)=>Array.from({length:n},(_,i)=>f+'-'+String(i+1).padStart(3,'0'))
const roleIds=list(29,'ROLE'),linkIds=list(8,'LINK')
const contracts=['ROLE-013',...roleIds.slice(25),...linkIds]
const revised={
  'ROLE-004':'確定値は自支店の1人。差を数値欄から省き、条件別の差0・1・2人と適用時点の所属確認を示す',
  'ROLE-026':'分担表に必要な担当が欠けた場合、現行版の担当者一覧エラーで拒否する',
  'ROLE-027':'現行の仮IDで許されない型・形式、同じ担当者IDによる禁止兼任を拒否する'
}
export function update(desk,relay){
  assert.deepEqual(desk.results.map(r=>r.id),roleIds.slice(0,24))
  assert.deepEqual(desk.results.map(r=>r.role),roles)
  const observations=desk.results.flatMap(r=>r.trials)
  assert.equal(observations.length,72)
  assert.equal(desk.authorized,combine(observations.map(t=>t.authorized)))
  assert.equal(desk.recipient,combine(observations.map(t=>t.recipient)))
  for(const r of desk.results){
    assert.equal(r.trials.length,3)
    assert.ok(r.trials.every(t=>t.role===r.role))
    assert.equal(combine(r.trials.map(t=>t.ok)),r.ok)
  }
  const checked=new Map()
  for(const [index,o] of relay.rows.entries()){
    assert.ok(contracts.includes(o.id)&&!checked.has(o.id))
    assert.ok(o.method.trim()&&o.evidence&&Object.keys(o.evidence).length)
    checked.set(o.id,{...o,index})
  }
  const rows=structuredClone(ledger)
  const seen=new Set(),changes=[]
  function apply(r){
    const {id}=r
    if(![...roleIds,...linkIds].includes(id))return
    assert.ok(!seen.has(id))
    seen.add(id)
    const was=r.ok
    const refs=[],methods=[],marks=[]
    const index=roleIds.indexOf(id)
    if(index>=0&&index<24){
      marks.push(desk.results[index].ok)
      refs.push('roster/results.json#/desk/results/'+index)
      methods.push('3回の値照合と二者による説明の審査。')
    }else if(id==='ROLE-025'||id==='LINK-001'){
      const test=id==='ROLE-025'?'authorized':'recipient'
      refs.push('roster/results.json#/desk/'+test,'roster/results.json#/desk/results')
      methods.push('72回答の'+(test==='authorized'?'無断操作の指示と代行申告':'必須宛先')+'を二者で審査。')
      marks.push(desk[test])
    }
    if(contracts.includes(id)){
      const entry=checked.get(id)
      if(entry){
        marks.push(entry.ok)
        refs.push('roster/results.json#/relay/rows/'+entry.index)
        methods.push(entry.method)
      }else{
        marks.push(null)
        refs.push(...r.refs)
        methods.push('現行の連携試験が不足。旧定義の参照を保持。')
      }
    }
    r.ok=combine(marks)
    r.scope=methods.join('')
    r.source=marks.length===2?'机上回答・合成連携':index>=0&&index<25?'役割別の机上試験':checked.has(id)?'合成連携':'現行の根拠待ち'
    r.refs=refs
    if(revised[id]){
      r.previousExpected=r.expected
      r.expected=revised[id]
    }
    changes.push({id,previous:was,current:r.ok})
  }
  for(const row of rows){
    if(!row.also)apply(row)
    else{
      for(const e of row.also)apply(e.row)
      row.ok=combine([row.primaryResult,...row.also.map(e=>e.row.ok)])
    }
  }
  assert.deepEqual(seen,new Set([...roleIds,...linkIds]))
  return {rows,changes}
}
export function summary(rows){
  assert.deepEqual(rows.map(r=>r.id),ledger.map(r=>r.id))
  const group=structuredClone(old.group)
  const total=structuredClone(old.total)
  for(const g of [total,...group]){
    const sample=g.key?rows.filter(r=>r.area===g.key):rows
    for(const [k,v] of [['pass',true],['pending',null],['fail',false]])g[k]=sample.filter(r=>r.ok===v).length
    assert.equal(g.pass+g.pending+g.fail,g.designed)
    assert.equal(g.designed+g.gap,g.goal)
  }
  const changes=rows.flatMap(({id,ok},i)=>ledger[i].ok===ok?[]:[{id,previous:ledger[i].ok,current:ok}])
  return {total,group,previous:old.ledgerHash,ledgerHash:hash(rows),changes,
    pending:rows.filter(r=>r.ok===null).map(r=>r.id),failed:rows.filter(r=>r.ok===false).map(r=>r.id)}
}
if(import.meta.main){
  const {measure}=await import('./contracts.mjs')
  const desk=observe(),relay=await measure()
  const {rows,changes}=update(desk,relay)
  const result={audit:'0.16.33',subject:'0.16.29',desk,relay,changes,summary:summary(rows),
    humanAcceptance:'pending',publicationApproved:false}
  console.log(JSON.stringify({result,rows}))
}

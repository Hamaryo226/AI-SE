import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import {summarize} from '../ledger.mjs'
import {decide} from '../../src/portfolio.mjs'
const raw=JSON.parse(fs.readFileSync('computed.json'))
const {ledger}=raw
const pick=(list,id)=>list.find(x=>x.name==='ai-se-skill-factory').details.find(r=>r.id===id)

function reject(change){
  const copy=structuredClone(ledger)
  change(copy)
  assert.throws(()=>summarize(copy))
}
test('設問を二重計上し、別の設問が1件欠落した場合を停止',()=>reject(list=>{
  const r=pick(list,'T01')
  r.cases[1]=r.cases[0]
}))
test('総数を保って設問を別の観点に移した場合も停止',()=>reject(list=>{
  const a=pick(list,'T01'),b=pick(list,'T02')
  ;[a.cases[0],b.cases[0]]=[b.cases[0],a.cases[0]]
}))
test('実製品の観測なしで環境判定だけを合格に変えた場合を停止',()=>reject(list=>{
  const row=pick(list,'O01')
  row.ok=true
  row.source='run'
  const skill=list.find(x=>x.name==='ai-se-skill-factory')
  skill.summary=decide(skill.details,skill.details.map(d=>d.id))
}))
test('作成支援の一件のみ変えスキルの集計と矛盾したら停止',()=>reject(list=>{
  pick(list,'X01').ok=false
}))
test('項目の欠落・重複を拒否',()=>{
  reject(list=>list[0].details.pop())
  reject(list=>{list[0].details[1]=list[0].details[0]})
})

test('作成支援の結果に別区分の項目を差し込めない',async()=>{
  const {itemReport}=await import('../ledger.mjs')
  const {versions,data}=await import('../review.mjs')
  const item=data('../recheck/evidence/results').ledger.find(r=>r.name==='ai-se-skill-factory')
  const extra=item.details.filter(r=>r.id.startsWith('X'))
    .map(({id,check,pass,critical,method,ok,reason})=>({id,check,pass,critical,method,ok,reason}))
  const fake={id:'O01',ok:true,method:'別区分の合成試験',reason:'製品の実測なし'}
  assert.throws(()=>itemReport(item,versions(),[...extra,fake]))
})

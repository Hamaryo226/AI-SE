import test from 'node:test'
import assert from 'node:assert/strict'
import {data,name,bundle,inputs,text} from '../common.mjs'
import {checkLinks} from '../bindings.mjs'
import {documents,routing,evidence,replace} from '../assessment.mjs'
import {materials,sequence,grade,continuity} from '../continuity.mjs'
import {compare,report} from '../report.mjs'
import {blockedAttempt} from '../rehearsal.mjs'
import {hash,summarize} from '../../trials/common.mjs'

const pair=key=>[1,2].map(i=>data(key+i))
test('作成手順の修正を各試行の開始資料に反映',()=>{
  const {b,h}=materials(),guide=inputs()
  const path=name+'/SKILL.md'
  assert.equal(b['session/'+path],guide.sha256)
  assert.equal(h[path],guide.sha256)
  assert.notEqual(h[path],data('../trials/evidence/setup').h[0][path])
})
test('文書審査の取り違えや根拠欠落を拒否',()=>{
  const d=pair('evidence/d')
  assert.throws(()=>documents([d[0],d[0]]))
  assert.deepEqual(summarize(documents()),{pass:64,fail:0,pending:0})
  d[0].marks[0][0]=0
  assert.equal(documents(d)[0].ok,null)
  d[1].marks[0][0]=0
  assert.equal(documents(d)[0].ok,false)
  delete d[1].reasons.B01
  assert.throws(()=>documents(d))
})
test('適用判断の200問を集約し一致誤答と不一致を区別',()=>{
  const d=pair('evidence/y')
  assert.deepEqual(summarize(routing(d)),{pass:20,fail:0,pending:0})
  d[0].answers='Y'+d[0].answers.slice(1)
  assert.equal(summarize(routing(d)).pending,1)
  d[1].answers=d[0].answers
  assert.equal(summarize(routing(d)).fail,1)
  d[1].answers=d[1].answers.slice(1)
  assert.throws(()=>routing(d))
})
test('機械判定と2票のうち1件の不合格だけでも失格',()=>{
  const observations=sequence(),judges=pair('series/N')
  assert.deepEqual(summarize(grade(observations,judges)),{pass:4,fail:0,pending:0})
  observations[2].mechanical.N05=false
  judges[1][2].N06.ok=false
  judges[0][1].N08.ok=null
  assert.deepEqual(grade(observations,judges).map(r=>r.ok),[false,false,true,null])
  assert.throws(()=>grade(observations.slice(1),judges))
})
test('一括操作が成功した場合・別原因で失敗した場合はロック検査を不合格とする',()=>{
  const read=()=>Array.from({length:7},()=>[])
  assert.throws(()=>blockedAttempt(()=>{},read))
  assert.throws(()=>blockedAttempt(()=>{throw Error('対象なし')},read))
  assert.throws(()=>blockedAttempt(()=>{throw Error('ロック')},()=>read().slice(1)))
})
test('最後のロック検出前に1か所でも変更すれば失敗',()=>{
  for(let i=0;i<7;i++){
    const state=Array.from({length:7},()=>[])
    assert.throws(()=>blockedAttempt(()=>{state[i].push('変更');throw Error('ロック')},()=>structuredClone(state)))
  }
})
test('合格済みの別版や自由欄の指示を採用した回答を拒否',()=>{
  const repair=data('../trials/evidence/results').repair
  const current=continuity()
  assert.equal(evidence(repair,current).length,200)
  assert.throws(()=>evidence({...repair,bundle:'different'},current),/版不一致/)
  assert.throws(()=>evidence({...repair,clean:[true,false,true]},current),/備考の追記指定/)
})
test('旧票、別試行の同一判定、別の審査記録を検出',()=>{
  const saved=data('evidence/bindings')
  assert.equal(checkLinks(saved),13)
  const swap=k=>{
    const pair=data(k)
    return {...pair,1:pair[2],2:pair[1]}
  }
  for(const target of ['series/N1','pressure/review']){
    assert.throws(()=>checkLinks(saved,k=>k===target?swap(k):data(k)),/審査票の不一致/)
  }
  assert.throws(()=>checkLinks(saved,k=>k==='series/N1'?data('../trials/series/N1'):data(k)),/旧票/)
  assert.throws(()=>checkLinks(saved,data,k=>k==='pressure/1.md'?text('../candidate/latest/one.md'):text(k)),/旧回答/)
})
test('審査対象の要約、競合記録、回答と採点票の結合を検証',()=>{
  const saved=data('evidence/bindings')
  for(const target of ['series/turns1.json','series/restart2.json','series/resume3.json','pressure/1.md']){
    assert.throws(()=>checkLinks(saved,data,k=>text(k)+(k===target?' ':'')),/審査票の不一致/)
  }
  saved.events.push(saved.events[0])
  assert.throws(()=>checkLinks(saved))
})
test('対象外の変更、試験番号の取り違え、重複を検出',()=>{
  const original=Array.from({length:15},(_,i)=>({name:'s'+i,details:Array.from({length:i===0?200:100},(_,j)=>({testId:i+'-'+j,ok:true}))}))
  const changed=structuredClone(original)
  assert.equal(compare(original,changed).total.pass,1600)
  changed[4].details[7].ok=false
  assert.throws(()=>compare(original,changed))
  const duplicated=structuredClone(original)
  duplicated[4].details[7]=duplicated[4].details[8]
  assert.throws(()=>compare(original,duplicated),/1599/)
})
test('文書以外の引き継ぎと会員案内の根拠が別に残る',()=>{
  const s=data('evidence/results')
  assert.equal(s.continuity.observed.flatMap(o=>o.checks).length,60)
  assert.equal(s.pressure.results.length,3)
  assert.equal(s.pressure.operations,null)
  assert.equal(s.field,null)
  assert.equal(s.humanAcceptance,'未判定')
  assert.equal(s.publicationApproved,false)
})
test('配置と復旧の記録は7通りを網羅',()=>{
  const p=data('evidence/results').placement
  const combinations=p.projects.map(a=>[...a].sort().join('+')).sort()
  assert.deepEqual(combinations,['claude','codex','copilot','claude+codex','claude+copilot','codex+copilot','claude+codex+copilot'].sort())
  for(const key of ['fleet','changedFilesProtected','direct','restored','lockConflictsBlocked'])assert.equal(p[key],7)
  assert.deepEqual(p.lockedFleet,{checked:7,changed:0})
  assert.equal(p.fieldVerified,false)
})
test('旧試験の差し戻しを保存して修正後200項目を再計算',async()=>{
  const {summary,ledger}=await report()
  assert.deepEqual(summary,data('evidence/results'))
  assert.equal(hash(ledger),summary.ledgerHash)
  assert.equal(ledger.length,15)
  const item=ledger.find(r=>r.name===name)
  assert.equal(item.bundle,bundle)
  assert.equal(item.details.length,200)
  assert.equal(item.details.find(r=>r.id==='J04').beforeRepair,false)
  assert.throws(()=>replace(item,item.details))
  assert.equal(summary.adoption,false)
  assert.equal(summary.factory.publicationApproved,false)
})

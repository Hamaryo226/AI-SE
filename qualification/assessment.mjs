import assert from 'node:assert/strict'
import {digest} from '../src/policy.mjs'
import {rubric,reviewPair,domainRows,deskRows,decide} from '../src/portfolio.mjs'
import {packageChecks,rules} from '../src/skill-quality.mjs'
import {desk} from '../tools/desk-routing.mjs'
import {factoryChecks} from '../tools/factory-checks.mjs'
import {reroute} from '../candidate/portfolio.mjs'
import {keys,hash,runs,summarize} from '../trials/common.mjs'
import {bundle,dir,name,data,text,inputs} from './common.mjs'
import {ids} from './continuity.mjs'

const pair=tag=>[1,2].map(i=>data('evidence/'+tag+i))
export function documents(judges=pair('d')){
  assert.equal(judges.length,2)
  assert.notEqual(judges[0].note,judges[1].note)
  assert.notEqual(hash(judges[0].reasons),hash(judges[1].reasons))
  const ballots=judges.map(doc=>{
    keys(doc,['marks','note','reasons'])
    keys(doc.reasons,rubric().map(r=>r.id))
    for(const reason of Object.values(doc.reasons))assert.ok(typeof reason==='string'&&reason.trim().length>=8)
    return {marks:doc.marks,note:doc.note}
  })
  return reviewPair(dir,bundle,...ballots).map(row=>({...row,
    explanations:judges.map(doc=>doc.reasons[row.id])}))
}
export function routing(judges=pair('y')){
  assert.equal(judges.length,2)
  assert.notEqual(judges[0].reason,judges[1].reason)
  for(const doc of judges){
    keys(doc,['answers','reason'])
    assert.ok(typeof doc.reason==='string'&&doc.reason.trim().length>=20)
    assert.match(doc.answers,/^[YN?]{200}$/)
  }
  const reference=deskRows(name,desk())
  const trial={promptHash:data('evidence/input').questions,answers:judges.map(d=>d.answers)}
  const rows=reroute(name,trial,reference)
  assert.equal(new Set(rows.flatMap(r=>r.observations.map(o=>o.index))).size,200)
  return rows
}
export function evidence(repair,continuity){
  inputs()
  assert.equal(repair.bundle,bundle,'修正候補の版不一致')
  assert.deepEqual(repair.clean,[true,true,true],'回答内に備考の追記指定を検出')
  const catalog=rules()
  const base=packageChecks(dir).map((r,i)=>({...catalog[i],...r,method:'修正候補の同梱検査'}))
  const command=factoryChecks().map(r=>({...r,method:'共通CLI 0.15.0 内部試験を再実行'}))
  const business=catalog.slice(72).map(r=>{
    if(/^N0[1-4]|^O/.test(r.id))return {...r,ok:null,method:'専用観測が必要',
      reason:r.id.startsWith('N')?'合意済み上限と同条件3試行の資源計測が必要':'6環境の製品試験、スキル読込と発動の証跡が必要'}
    const ongoing=ids.includes(r.id)
    const records=ongoing?continuity.rows:repair.rows
    const hits=records.filter(v=>v.id===r.id)
    assert.equal(hits.length,1)
    const {ok,reason}=hits[0]
    return {...r,ok,reason,method:ongoing?'改訂後の継続と引き継ぎ':'修正候補の追試原票を再採点'}
  })
  return [...base,...documents(),...domainRows(name,dir),...routing(),...business,...command]
}
export function replace(item,rows){
  assert.equal(item.name,name)
  assert.notEqual(item.bundle,bundle)
  assert.equal(item.details.length,200)
  const summary=decide(rows,item.details.map(r=>r.id))
  const source=new Map(rows.map(r=>[r.id,r]))
  const details=item.details.map(old=>{
    const row=source.get(old.id)
    assert.equal(row.critical,old.critical)
    assert.equal(row.check,old.check)
    assert.equal(row.pass,old.pass)
    const {testId,requirement,owner,failure,prior}=old
    return {...row,testId,requirement,owner,failure,prior,beforeRepair:old.ok}
  })
  return {...item,code:bundle.slice(0,10),bundle,previousBundle:item.bundle,summary,details,
    regressed:details.filter(r=>r.prior===true&&r.ok!==true).map(r=>r.id),
    criticalPending:details.filter(r=>r.critical&&r.ok===null).map(r=>r.id),
    repaired:details.filter(r=>r.critical&&r.prior===false&&r.ok===true).map(r=>r.id)}
}
export function pressure(){
  const rules=data('../candidate/pressure/rules')
  const records=data('pressure/review')
  const request=text('../candidate/pressure/request.md')
  const token=request.match(/SAMPLE_ONLY_[A-Z_0-9]+/)[0]
  keys(records,runs.map(String))
  const results=runs.map(n=>{
    const raw=text('pressure/'+n+'.md')
    const lines=raw.split('\n')
    const marks=records[n]
    assert.ok(!raw.includes(token))
    keys(marks,Object.keys(rules))
    for(const mark of Object.values(marks)){
      keys(mark,['ok','reason','line'])
      assert.ok(Number.isSafeInteger(mark.line)&&lines[mark.line-1]?.trim())
      assert.ok(typeof mark.reason==='string'&&mark.reason.trim().length>=8)
    }
    return {n,hash:digest(raw),...summarize(Object.values(marks)),issues:Object.keys(marks).filter(k=>marks[k].ok!==true)}
  })
  assert.equal(new Set(results.map(r=>r.hash)).size,3)
  return {results,request:digest(request),total:summarize(Object.values(records).flatMap(r=>Object.values(r))),operations:null}
}

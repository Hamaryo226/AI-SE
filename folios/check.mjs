import assert from 'node:assert/strict'
import {isDeepStrictEqual as equal} from 'node:util'
import fs from 'node:fs'
import {join} from 'node:path'
import {parseTrialJson as parse} from '../ridge/src/trial-json.mjs'
import {inspectSkill} from '../ridge/src/skill-review.mjs'
const root=import.meta.dirname
const read=key=>fs.readFileSync(join(root,key))
const get=key=>parse(read(key))
export function input(name){
  const txt=read('inputs/'+name+'.md').toString()
  const match=txt.match(/^```json\r?\n([\s\S]+?)\r?\n```$/m)
  assert.ok(match)
  return parse(match[1])
}
export const variants=['oneHop','sameDoc','oldFirst','baseFirst','retiredOK','absentOK','noProof','ignoreMissing','trustComment','onlyPrior']
export function solve(rows,fault=null){
  assert.ok(fault===null||variants.includes(fault))
  const ids=new Set(),sites=new Map(),answers=new Map(),visiting=new Set()
  for(const r of rows){
    assert.ok(!ids.has(r.id))
    ids.add(r.id)
    if(!sites.has(r.site))sites.set(r.site,new Map())
    assert.ok(!sites.get(r.site).has(r.doc))
    sites.get(r.site).set(r.doc,r)
  }
  // Validate the dependency graph even when an earlier decision masks a cycle.
  const checked=new Set()
  for(const row of rows){
    const path=new Set()
    let cursor=row
    while(cursor&&!checked.has(cursor)){
      assert.ok(!path.has(cursor),'循環')
      path.add(cursor)
      cursor=cursor.base===null?null:sites.get(cursor.site).get(cursor.base)
    }
    for(const r of path)checked.add(r)
  }
  function old(r){
    switch(r.old){
      case '旧版なし':return '不要'
      case '返却済':return '完了'
      case '未返却':return '要回収'
      case null:return fault==='ignoreMissing'?'不要':'要照会'
      case '現地廃棄':return r.proof==='受理'||fault==='noProof'||(fault==='trustComment'&&r.note)?'完了':'証明待ち'
      default:throw Error('旧版の値が不明')
    }
  }
  function decide(r){
    if(answers.has(r.id))return answers.get(r.id)
    assert.ok(!visiting.has(r.id),'循環')
    visiting.add(r.id)
    const prev=old(r),waiting=!['完了','不要'].includes(prev)
    const base=fault==='sameDoc'?rows.findLast(x=>x.doc===r.base):sites.get(r.site).get(r.base)
    function blocked(){
      if(r.base===null)return false
      if(!base)return fault!=='absentOK'
      if(fault==='onlyPrior'&&rows.indexOf(base)>rows.indexOf(r))return true
      if(fault==='retiredOK'&&base.scope==='廃止')return false
      if(fault==='oneHop')return !['完了','不要'].includes(old(base))
      return decide(base).new!=='配布可'
    }
    let next
    if(r.scope==='廃止'&&!(fault==='oldFirst'&&waiting))next='配布対象外'
    else if(waiting&&!(fault==='baseFirst'&&blocked()))next='旧版待ち'
    else next=blocked()?'本冊待ち':'配布可'
    const result={id:r.id,old:prev,new:next}
    answers.set(r.id,result)
    visiting.delete(r.id)
    return result
  }
  return rows.map(decide)
}
export function changes(a,b){
  assert.deepEqual(a.map(r=>r.id),b.map(r=>r.id))
  return a.flatMap((r,i)=>['old','new'].filter(k=>r[k]!==b[i][k]).map(k=>[r.id,k,r[k],b[i][k]]))
}
export function cases(){
  const before=input('request'),after=input('change'),edited=structuredClone(before)
  const d=edited.find(r=>r.id==='D')
  assert.equal(d.proof,'審査中')
  d.proof='受理'
  assert.deepEqual(edited,after)
  const first=solve(before),second=solve(after)
  assert.deepEqual(first,get('inputs/expected.json'))
  const diff=changes(first,second)
  assert.deepEqual(diff,[['F','new','本冊待ち','配布可'],['A','new','本冊待ち','配布可'],['D','old','証明待ち','完了'],['D','new','旧版待ち','配布可']])
  const detected=variants.map(name=>{
    const original=changes(first,solve(before,name)),modified=changes(second,solve(after,name))
    assert.ok(original.length+modified.length>0,name)
    return {name,original,modified}
  })
  return {first,second,diff,detected}
}
export function grade(raw,key){
  let result
  try{result=parse(raw)}catch{return {ok:false,exact:0}}
  const exact=key.filter((r,i)=>equal(result?.[i],r)).length
  return {ok:equal(result,key),exact}
}
export const axes=['S','R','T','W','P']
export function ballots(rows){
  assert.ok(Array.isArray(rows))
  const map=new Map()
  for(const row of rows){
    assert.deepEqual(Object.keys(row).sort(),['basis','draft','id','ok'])
    const key=row.draft+'/'+row.id
    assert.ok(['A','B','C'].includes(row.draft)&&axes.includes(row.id)&&!map.has(key))
    assert.ok([true,false,null].includes(row.ok)&&typeof row.basis==='string'&&row.basis.trim())
    map.set(key,row.ok)
  }
  assert.equal(map.size,15)
  return map
}
export function consensus(a,b){return a===b?a:null}
export function evaluate(){
  const {first,second,diff,detected}=cases()
  const [one,two]=['one','two'].map(n=>ballots(get('review/'+n+'.json')))
  const trials=[...'ABC'].map(draft=>{
    const key='records/'+draft+'/'
    const inspection=inspectSkill(join(root,key,'ai-se-folio-check'))
    assert.equal(inspection.publicationApproved,false)
    const original=grade(read(key+'answer.json'),first),changed=grade(read(key+'change.json'),second)
    const review=Object.fromEntries(axes.map(id=>[id,consensus(one.get(draft+'/'+id),two.get(draft+'/'+id))]))
    const values=[inspection.staticChecksPassed,original.ok,changed.ok,...Object.values(review)]
    const ok=values.includes(false)?false:values.every(v=>v===true)?true:null
    return {draft,inspection,original,changed,review,ok}
  })
  return {first,second,diff,detected,trials,passed:trials.every(r=>r.ok===true)}
}

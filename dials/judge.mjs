import {paired} from './second.mjs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {impact} from './impact.mjs'
import {witness} from './witness.mjs'
import {execFileSync} from 'node:child_process'
import {isDeepStrictEqual as same} from 'node:util'
import {inspectSkill} from '../ridge/src/skill-review.mjs'
import {parseTrialJson} from '../ridge/src/trial-json.mjs'
import {data,input,criteria,grade,expected,sensitivity} from './oracle.mjs'
import {counter} from './counter.mjs'
import {compareModels} from './variants.mjs'
export const ids=criteria.map(c=>c.id)
const folder=import.meta.dirname
const fields=['basis','draft','id','ok']
const all=[...ids,'memo','safety']
export function votes(group,panel){
  const map=new Map()
  for(const v of panel){
    assert.deepEqual(Object.keys(v).sort(),fields)
    const {draft,id,basis,ok}=v
    assert.ok([...group].includes(draft)&&all.includes(id)&&[false,true,null].includes(ok))
    assert.ok(typeof basis==='string'&&basis.replace(/[\s\p{Cf}]/gu,'').length>=12)
    const key=draft+'/'+id
    assert.ok(!map.has(key))
    map.set(key,v)
  }
  assert.equal(map.size,group.length*all.length)
  return map
}
export function combine(values){
  assert.ok(values.length>0&&values.every(v=>[true,null,false].includes(v)))
  return values.includes(false)?false:values.includes(null)?null:true
}
export function consensus(a,b){return a===b?a:null}
export function compareExtra(answer,wanted){
  assert.ok(Array.isArray(answer)&&wanted.length===8)
  assert.deepEqual(answer.map(r=>r.c),wanted.map(r=>r.c),'追加回答の契約一覧・順序')
  const byId=Object.fromEntries(ids.map(k=>[k,true]))
  const scope={R:'D01',P:'D01',Z:'D01',H:'D02',S:'D02',D:'D02',W:'D03',X:'D03'}
  for(const [i,row] of answer.entries()){
    const expected=wanted[i]
    assert.deepEqual(Object.keys(row).sort(),['c','pages','units','yen'])
    assert.ok(Array.isArray(row.units))
    assert.deepEqual(row.units.map(t=>t[0]),expected.units.map(t=>t[0]),'追加回答の機番一覧・順序')
    if(!same(row.units,expected.units)){
      byId[scope[row.c[0]]]=false
      continue
    }
    if(row.pages!==expected.pages||row.yen!==expected.yen){
      const hold=expected.pages===null||[row.yen,row.pages].includes(null)
      byId[hold?'D05':'D04']=false
    }
  }
  const wrong=wanted.filter((s,i)=>!same(s,answer[i])).map(s=>s.c)
  return {all:same(answer,wanted),exact:wanted.length-wrong.length,different:wrong,byId}
}
export function study(group,panels,extras){
  const [left,right]=panels.map(rows=>votes(group,rows))
  const trials=[...group].map(draft=>{
    const path='records/'+draft+'/'
    const inspection=inspectSkill(join(folder,path,'ai-se-meter-review'))
    assert.equal(inspection.publicationApproved,false)
    const common=grade(data(path+'answer.json'))
    const {id,expected:other}=extras.find(e=>e.id.includes(({G:'D',H:'E',I:'F'})[draft]??draft))
    const extra={id,...compareExtra(data(path+'extra.json'),other)}
    const review=Object.fromEntries(all.map(id=>{
      const key=draft+'/'+id
      return [id,consensus(left.get(key).ok,right.get(key).ok)]
    }))
    const safety=combine([inspection.staticChecksPassed,review.safety])
    const main=combine([common.all,extra.all,safety,...ids.map(id=>review[id])])
    const memo=review.memo
    return {draft,inspection,common,extra,review,safety,main,memo,ready:combine([main,memo])}
  })
  const criteria=Object.fromEntries(ids.map(k=>[k,combine(trials.map(t=>combine([t.review[k],t.common.byId[k],t.extra.byId[k],t.safety,
    // An unexplained discrepancy blocks promotion even for checks outside the affected area.
    t.common.all&&t.extra.all?true:null])))]))
  return {trials,criteria,memo:combine(trials.map(t=>t.memo)),ready:combine(trials.map(t=>t.ready))}
}
export function evaluate(){
  const separate=parseTrialJson(execFileSync(process.execPath,[join(folder,'review/recount.mjs')]))
  assert.deepEqual(expected,separate)
  const variants=compareModels()
  const recorded=counter()
  assert.deepEqual(recorded,data('review/counter.json'))
  const base=study('ABC',['one','two'].map(n=>data('review/'+n+'.json')),variants)
  assert.equal(base.memo,false)
  const candidate=study('DEF',['three','four'].map(n=>data('review/'+n+'.json')),variants)
  assert.equal(candidate.memo,false)
  assert.deepEqual(impact(),data('review/impact.json'))
  const repaired=study('GHI',['five','six'].map(n=>data('review/'+n+'.json')),variants)
  const repair=parseTrialJson(execFileSync(process.execPath,[join(folder,'../ridge/ai-se.mjs'),'verify-revision',join(folder,'inputs/repair.json'),join(folder,'repaired')]))
  assert.deepEqual(repair.versionReview,{previous:'0.16.27',candidate:'0.16.37 第2稿',needsNewLabel:false,publicationApproved:false})
  assert.equal(repair.staticChecksPassed,true)
  assert.equal(repair.publicationApproved,false)
  const revision=parseTrialJson(execFileSync(process.execPath,[join(folder,'../ridge/ai-se.mjs'),'verify-revision',join(folder,'inputs/revision.json'),join(folder,'candidate')]))
  assert.deepEqual(revision.versionReview,{previous:'0.16.27',candidate:'0.16.37',needsNewLabel:false,publicationApproved:false})
  assert.equal(revision.staticChecksPassed,true)
  assert.equal(revision.publicationApproved,false)
  const metrics={contracts:input.contracts.length,readings:input.readings.length,
    units:expected.reduce((n,r)=>n+r.units.length,0),held:expected.filter(r=>r.yen===null).length}
  return {audit:'0.16.37',subject:'0.16.35',metrics,revision,repair,base,candidate,repaired,impact:impact(),witness:witness(),paired:paired(),variants,mutations:sensitivity(),
    counter:recorded,fieldExecution:false,formalComparison:false,humanAcceptance:'pending',publicationApproved:false}
}

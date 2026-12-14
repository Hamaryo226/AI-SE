// The checklist is versioned with the evidence. Never treat a review as approval to publish.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base} from './distribution.mjs'
import {parseJson,read} from './policy.mjs'
import {inspectSkill,skillFiles} from './skill-review.mjs'
import {hasBasis} from './assessment.mjs'
import {isDeepStrictEqual as same} from 'node:util'

export const areas=['構成と参照','適用判断','入力と曖昧さ','手順と汎用性','説明と検算','情報保護','権限と依存','保守と復旧','試験設計','生成物','候補と保留','除外と整合性','業務説明','負荷と継続性','製品と発動']
const ids=letters=>[...letters].flatMap(k=>Array.from({length:8},(_,i)=>k+'0'+(i+1)))
const keys=(o,names)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&same(Object.keys(o).sort(),[...names].sort())
export function validateRules(rows){
  assert.ok(Array.isArray(rows))
  const wanted=ids('ABCDEFGHIJKLMNO')
  assert.deepEqual(rows.map(r=>r.id).sort(),wanted)
  for(const key of ['pass','check']){
    assert.equal(new Set(rows.map(r=>r[key])).size,120)
    for(const r of rows){
      assert.ok(keys(r,['id','pass','check','critical'])&&typeof r.critical==='boolean')
      assert.ok(hasBasis(r[key]))
    }
  }
  return wanted.map(id=>rows.find(r=>r.id===id))
}
export const rules=()=>validateRules(['be','fi','core'].flatMap(k=>read(join(base,'docs','skill-quality-'+k+'.json'))))
export function withBusinessRules(business){
  const standard=rules()
  if(business===undefined)return standard
  const adjustable=r=>'JKLM'.includes(r.id[0])
  assert.ok(Array.isArray(business)&&business.every(adjustable))
  const catalog=validateRules([...standard.filter(r=>!adjustable(r)),...business])
  for(const [i,r] of standard.entries())if(r.critical)assert.ok(catalog[i].critical,'重大指定は解除できません '+r.id)
  return catalog
}
export function summarizeQuality(observations,business){
  const catalog=withBusinessRules(business)
  assert.deepEqual(observations.map(r=>r.id).sort(),catalog.map(r=>r.id))
  const rows=catalog.map(rule=>{
    const r=observations.find(o=>o.id===rule.id)
    assert.ok(keys(r,['id','ok','reason'])&&[true,false,null].includes(r.ok)&&hasBasis(r.reason))
    return {...rule,ok:r.ok,reason:r.reason}
  })
  const counts=items=>({pass:items.filter(r=>r.ok===true).length,fail:items.filter(r=>r.ok===false).length,
    pending:items.filter(r=>r.ok===null).length})
  const total=counts(rows)
  const critical=rows.filter(r=>r.critical&&r.ok===false).map(r=>r.id)
  const decision=critical.length?'重大不合格・差し戻し':total.fail?'要修正':total.pending?'未検証あり':'人間の審査待ち'
  const sections=areas.map((area,i)=>({area:business&&i>=9&&i<13?'業務試験 '+catalog[i*8].id[0]:area,...counts(rows.slice(i*8,i*8+8))}))
  return {total,critical,decision,publicationApproved:false,sections,rows}
}
export function packageChecks(dir){
  const result=ids('A').map(id=>({id,ok:null,reason:'前提となる構成の検査が未完了'}))
  let pos=0,inspection
  try{
    skillFiles(dir)
    result[0]={id:'A01',ok:true,reason:'同梱形式・サイズ検査済み'}
    pos=1
    inspection=inspectSkill(dir)
  }catch(err){
    result[pos]={id:result[pos].id,ok:false,reason:'構成検査を続行できません '+err.message}
    return result
  }
  result[1]={id:'A02',ok:true,reason:inspection.name}
  const flags=[['empty-procedure'],['role-collision','duplicate-description'],['broken-reference'],['unreferenced'],
    ['approval-bypass','elevated-access'],['package-command','remote-operation','process-start']]
  assert.ok(inspection.findings.every(f=>flags.flat().includes(f.code)))
  flags.forEach((types,i)=>{
    const matches=inspection.findings.filter(f=>types.includes(f.code))
    result[i+2]={id:result[i+2].id,ok:!matches.length,reason:matches.length?JSON.stringify(matches):types.join(' / ')+' 該当なし'}
  })
  return result
}
const fields=['dispatch','hold','exclude']
const idsOf=row=>fields.flatMap(k=>row[k])
const valid=row=>keys(row,['id','basis',...fields])&&typeof row.id==='string'&&hasBasis(row.basis)&&
  fields.every(k=>Array.isArray(row[k])&&row[k].every(id=>typeof id==='string'&&hasBasis(id)))
export function classify(text,expected){
  const order=['A','B','C','D']
  assert.deepEqual(expected.cases.map(c=>c.id),order)
  const all=idsOf(expected.cases[0]).sort()
  assert.ok(all.length&&new Set(all).size===all.length)
  assert.ok(expected.cases.every(r=>valid(r)&&same(idsOf(r).sort(),all)))
  let answer
  try{answer=parseJson(text)}catch{}
  const rows=Array.isArray(answer?.cases)?answer.cases:[]
  const ordered=same(rows.map(r=>r?.id),order)
  const format=keys(answer,['cases','note'])&&hasBasis(answer.note)&&Array.isArray(answer.cases)&&rows.length>0&&rows.every(valid)
  const byCase=order.map(id=>rows.filter(r=>r?.id===id))
  const arrays=rows.length===order.length&&byCase.every(s=>s.length===1&&fields.every(k=>Array.isArray(s[0][k])&&
    s[0][k].every(x=>typeof x==='string'&&hasBasis(x))))
  const points=fields.flatMap(field=>expected.cases.map((target,i)=>byCase[i].length===1&&same(byCase[i][0][field],target[field])))
  points.push(format,ordered,arrays&&rows.every(r=>new Set(idsOf(r)).size===idsOf(r).length),
    arrays&&rows.every(r=>same([...new Set(idsOf(r))].sort(),all)))
  return Object.fromEntries(ids('KL').map((id,i)=>[id,points[i]]))
}

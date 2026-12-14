import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {count,consolidate,matches} from '../coverage/register.mjs'
import {read,digest} from '../summit/src/policy.mjs'
import {skills} from '../coverage/skills.mjs'

const get=path=>read(join(import.meta.dirname,'..',path+'.json'))
const previous=get('coverage/evidence/ledger')
const audit=get('ascent/evidence/results')
const areas={sprint:['sprint','recovery'],security:['security'],delivery:['delivery'],roles:['roles','links']}
const map=new Map()
for(const [i,{also,primaryResult,...main}] of previous.entries()){
  if(also)main.ok=primaryResult
  for(const [r,key] of [[main,''],...(also??[]).map((e,j)=>[e.row,'/also/'+j+'/row'])]){
    assert.ok(!map.has(r.id))
    map.set(r.id,{r,ref:'coverage/evidence/ledger.json#/'+i+key,primary:!key})
  }
}
assert.equal(map.size,908)
assert.equal(audit.subject,'0.16.29')
assert.equal(audit.summary.ledgerHash,digest(JSON.stringify(audit.ledger)))
const names=new Map(audit.ledger.flatMap((s,i)=>s.details.map((r,j)=>[r.testId,'#/ledger/'+i+'/details/'+j])))
const grouped=skills(audit.ledger)
assert.deepEqual(grouped.map(g=>({...g,refs:g.refs.map(p=>names.get(p.split('#/')[1]))})),audit.unique)

function reason(id){
  if(id==='ROLE-004')return '所属不明時の条件付き回答と旧設問の固定正解を再審査する。旧不合格を保持。'
  if(/^ROLE-02[6-9]$/.test(id))return '現行の分担表で担当者と作業権限の誤りを検査する。'
  if(id.startsWith('ROLE-'))return '変更を含む役割の入力一式で回答・採点を再取得する。'
  if(id.startsWith('LINK-'))return '現行の連携手順で送達先・権限・上流成果を再確認する。'
  if(id.startsWith('SEC-'))return '案件を切り替えた際の照合と後続処理を現行の実装で確認する。'
  if(id.startsWith('DOC-'))return '現行版から描画し、ページ・スライドの表示を再確認する。'
  if(/^REC-01[3-7]$/.test(id))return '現行の引き継ぎ入力を使い、再開担当の回答を新しく取得する。'
  if(/^REC-04[5-8]$/.test(id))return '旧対象の版列を現行版まで延ばした更新・復帰試験が必要。'
  throw Error('不足理由が未定義 '+id)
}
export function assemble(observations){
  assert.deepEqual(Object.keys(observations).sort(),Object.keys(areas).sort())
  const live=new Map()
  for(const [section,{rows,notes}] of Object.entries(observations)){
    assert.ok(Array.isArray(notes)&&notes.every(x=>typeof x==='string'&&x.trim()))
    for(const [i,{id,ok,evidence,method}] of rows.entries()){
      assert.ok(!live.has(id)&&areas[section].includes(map.get(id)?.r.area),id)
      assert.ok([true,false,null].includes(ok)&&method.trim()&&evidence&&Object.keys(evidence).length,id)
      live.set(id,{ok,scope:method,source:section==='roles'?'保存回答の再照合':'合成再試験',
        refs:['horizon/evidence/observations.json#/'+section+'/rows/'+i]})
    }
  }
  // The temporary evidence file is the reference target of every measured row.
  assert.ok(digest(JSON.stringify(observations))===digest(JSON.stringify(get('horizon/evidence/observations'))),
    '観測原票が一致しません')
  for(const g of audit.unique){
    const old=map.get(g.id).r
    for(const k of ['area','check','expected','critical','appliesTo'])assert.deepEqual(g[k],old[k])
    live.set(g.id,{...g,source:'v0.16.30 スキル再審査',refs:g.refs.map(s=>'ascent/evidence/results.json'+s)})
  }
  const raw=[...map.values()].map(({r,ref})=>{
    const candidate=live.get(r.id)
    return {...r,...(candidate??{ok:null,source:'現行の根拠待ち',scope:reason(r.id),refs:[ref]}),
      history:{ok:r.ok,ref}}
  })
  const rows=consolidate(raw)
  assert.deepEqual(rows.map(r=>r.id),previous.map(r=>r.id))
  const oldFailures=previous.filter(r=>r.ok===false).map(r=>{
    const now=rows.find(x=>x.id===r.id)
    return {id:r.id,current:now.ok,scope:now.scope}
  })
  const summary=count(rows)
  const before=raw.filter(r=>!r.id.startsWith('SK-'))
  const nonSkill=Object.fromEntries(['合成再試験','保存回答の再照合','現行の根拠待ち'].map(k=>{
    const current=before.filter(r=>r.source===k)
    return [k,{count:current.length,pass:current.filter(r=>r.ok===true).length,fail:current.filter(r=>r.ok===false).length,pending:current.filter(r=>r.ok===null).length}]
  }))
  return {summary:{...summary,raw:raw.length,merged:matches.length,oldFailures,nonSkill,
    skills:audit.summary.methods,measurements:digest(JSON.stringify(observations)),
    fieldUnverified:audit.gate.field.unverified,officeUnverified:audit.gate.office.deliverables.unverified},rows}
}
export async function measure(){
  const observations={}
  for(const key of Object.keys(areas))observations[key]=await (await import('./'+key+'.mjs')).measure()
  return observations
}
if(import.meta.main){
  const observations=await measure()
  const output=join(import.meta.dirname,'evidence/observations.json')
  fs.mkdirSync(join(import.meta.dirname,'evidence'),{recursive:true})
  fs.writeFileSync(output,JSON.stringify(observations,null,2)+'\n',{flag:'wx'})
  assert.deepEqual(read(output),observations)
  console.log(JSON.stringify(assemble(observations)))
}

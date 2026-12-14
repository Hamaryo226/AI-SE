// Validate evidence from independent sessions and aggregate marks. No agents are launched here.
import fs from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {assessWork} from '../src/assessment.mjs'
const root=join(base,'evidence/factory-v6')
const path=(...parts)=>join(root,...parts)
const load=(...parts)=>fs.readFileSync(path(...parts),'utf8')
const skill='ai-se-return-check'
const creator='ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md'
const body=key=>load(key,skill,'SKILL.md')
export function packet(key){
  const spec=read(path(key,'spec.json'))
  return [body(key),'## 評価用ケース',JSON.stringify(spec.examples,null,2),'## メモ',
    load(key,'note.md').replaceAll(/(?:v[56]|guide)[.]md/g,'作成指針')].join('\n')
}
export function summarize(result){
  return result.groups.map(({variant,points,max,totals,critical})=>{
    const rows=result.rows.filter(r=>r.variant===variant).sort((a,b)=>a.trial-b.trial)
    const scores=rows.map(r=>r.points.reduce((n,p)=>n+p,0))
    const avg=points/scores.length
    const sd=Math.sqrt(scores.reduce((s,v)=>s+(v-avg)**2,0)/(scores.length-1))
    return {variant,scores,points,max,mean:+avg.toFixed(3),sampleSD:+sd.toFixed(3),totals,critical}
  })
}
function verify(name,versions,labels,question,rubric){
  const dir=path(name)
  const record=read(path(name,'record.json'))
  assert.equal(load(name,'problem.md'),load(question))
  assert.equal(load(name,'rubric.md'),load(rubric))
  const plan=read(path(name,'plan.json'))
  assert.deepEqual(plan.versions,versions)
  const result=assessWork(dir,path(name,'key.json'),path(name,'marks.json'),record.keyHash)
  assert.deepEqual(result,read(path(name,'report.json')))
  const {entries,promptHash,rubricHash}=read(path(name,'key.json'))
  const hashes=[['problem.md',promptHash],['rubric.md',rubricHash]]
  for(const {answer,variant,trial,code,sha256} of entries){
    const key=labels[variant]+trial
    assert.equal(answer,key+'.md')
    if(name==='first'||name==='final')assert.equal(load(name,answer),packet(key))
    hashes.push([code+'.md',sha256])
  }
  assert.equal(record.count,entries.length)
  assert.equal(record.reviewHash,digest(JSON.stringify(hashes,null,2)+'\n'))
  return {groups:summarize(result),losses:result.losses,duplicateContent:result.duplicateContent}
}
function variation(){
  const a=read(path('first','report.json')),b=read(path('final','report.json'))
  assert.deepEqual(a.criteria,b.criteria)
  const changes=[]
  for(const row of a.rows){
    const next=b.rows.find(n=>n.answer===row.answer)
    assert.equal(row.sha256,next.sha256)
    row.points.forEach((v,i)=>{
      if(next.points[i]!==v)changes.push({answer:row.answer,criterion:a.criteria[i],change:next.points[i]-v})
    })
  }
  return {observations:a.rows.length*a.criteria.length,changes,
    net:changes.reduce((n,r)=>n+r.change,0),absolute:changes.reduce((n,r)=>n+Math.abs(r.change),0)}
}
export function compare(){
  const inputs=read(path('inputs.json'))
  const names=['examples/returns/assignment.md','examples/returns/brief.md','examples/reservation/catalog.txt',
    ...[1,2,3].map(i=>'evidence/returns/pre'+i+'.md'),'examples/returns/problem.md']
  assert.deepEqual(Object.keys(inputs).sort(),names.sort())
  for(const name of names)assert.equal(digest(fs.readFileSync(join(base,name))),inputs[name])
  const ref=read(path('guide.json')).prefixSHA256
  const v5=digest(load('../factory-v5/recheck',creator)),v6=digest(load(creator))
  const first=verify('first',{none:ref,candidate:v5},{none:'ac',candidate:'se'},'question.md','rubric.md')
  const final=verify('final',{none:ref,previous:v5,candidate:v6},{none:'ac',previous:'se',candidate:'im'},'question.md','rubric.md')
  const labels={none:'a',reference:'b',previous:'c',candidate:'d'}
  const skills={none:'without-skill',reference:digest(body('ac1')),previous:digest(body('se1')),candidate:digest(body('im1'))}
  const original=verify('original',skills,labels,'../../examples/returns/problem.md','../returns/rubric.md')
  const changed=verify('changed',skills,labels,'contract.md','contract-key.md')
  const opening=verify('opening',{none:skills.reference,candidate:skills.candidate},{none:'x',candidate:'y'},'opening/problem.md','opening/rubric.md')
  const bytes={}
  for(const prefix of ['ac','se','im']){
    bytes[prefix]=[1,2,3].map(i=>Buffer.byteLength(body(prefix+i)))
  }
  return {scope:'明示した手順と合成案件での独立試行。実製品の発動・費用・性能は未測定。',
    skillBytes:bytes,first,final,variation:variation(),original,changed,opening,publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(compare(),null,2))

import assert from 'node:assert/strict'
import {join} from 'node:path'
import fs from 'node:fs'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {routingCases} from '../src/routing-cases.mjs'
const root=join(base,'evidence/assurance-v9/recheck')
const get=k=>fs.readFileSync(join(root,k),'utf8')
export function validQuestions(rows){
  return Array.isArray(rows)&&rows.every(q=>Array.isArray(q)&&q.length===2&&typeof q[0]==='string'&&q[0].trim()&&[true,false,null].includes(q[1]))
}
export function recheck(){
  const skill='ai-se-deliverables'
  const initial=routingCases().filter(c=>c.skill===skill).map(c=>[c.prompt,c.expected])
  const novel=read(join(root,'transfer.json'))
  const items=[...initial,...novel]
  assert.ok(validQuestions(items))
  assert.equal(initial.length,200)
  assert.equal(novel.length,20)
  assert.equal(new Set(items.map(([question])=>question)).size,220)
  const variants={}
  const sources={}
  for(const [name,parent] of [['old',join(base,'skills')],['new',root]]){
    const dir=join(parent,skill)
    const scan=inspectSkill(dir)
    assert.ok(scan.staticChecksPassed)
    sources[name]=fs.readFileSync(join(dir,'SKILL.md'),'utf8').split('\n')
    variants[name]={sha256:scan.sha256,description:sources[name][2],trials:[]}
  }
  assert.notEqual(variants.old.description,variants.new.description)
  assert.deepEqual(sources.old.filter((_,i)=>i!==2),sources.new.filter((_,i)=>i!==2))
  const key=read(join(root,'key.json'))
  assert.deepEqual(key.map(r=>r.n),[1,2,3,4,5,6])
  assert.equal(new Set(key.map(r=>r.sha256)).size,6)
  for(const {n,key:name,ids,sha256} of key){
    const variant=variants[name]
    assert.deepEqual(ids.slice().sort((a,b)=>a-b),items.map((_,i)=>i))
    const input=variant.description+'\n'+ids.map((id,i)=>String(i+1)+' '+items[id][0]).join('\n')+'\n'
    assert.equal(digest(input),sha256)
    const raw=get(n+'.txt').trim()
    assert.match(raw,/^[YN?]{220}$/)
    const differences=[]
    let positive=0,negative=0,ambiguous=0
    for(const [i,id] of ids.entries()){
      const [request,expected]=items[id],target=expected===null?'?':expected?'Y':'N'
      if(raw[i]!==target)differences.push({id,request,target,choice:raw[i]})
      if(target==='Y'&&raw[i]==='Y')positive++
      if(target==='N'&&raw[i]==='N')negative++
      if(target==='?'&&raw[i]==='?')ambiguous++
    }
    const replay=200-differences.filter(d=>d.id<200).length
    const transfer=20-differences.filter(d=>d.id>=200).length
    variant.trials.push({n,sha256:digest(raw),replay,transfer,positive,negative,ambiguous,differences})
  }
  for(const v of Object.values(variants))assert.equal(v.trials.length,3)
  return {scope:'説明文の匿名判定。各220問を別担当で3試行。製品での発動記録なし。',variants,publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(recheck(),null,2))

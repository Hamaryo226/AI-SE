// One anonymous desk classification per prompt. Never count these as product events.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {catalog,summarize,keyOf,types} from '../src/routing-study.mjs'
const dir=join(base,'evidence/assurance-v9')
export function decode(text){
  const lines=text.trim().split(/\r?\n/)
  assert.equal(lines.length,20)
  assert.ok(lines.every(row=>/^[YN?]{10}$/.test(row)))
  return lines.join('').split('').map(ch=>({Y:'selected',N:'other','?':'clarify'})[ch])
}
export function desk(){
  const {cases,corpus,build}=catalog()
  const byId=new Map(cases.map(c=>[c.id,c]))
  const key=read(join(dir,'batch-key.json'))
  assert.equal(key.corpus,corpus)
  assert.deepEqual(key.build,build)
  assert.deepEqual(key.sets.map(s=>s.skill),Object.keys(build))
  const observed=new Map(),answerHashes={}
  for(const [i,{serial,role,skill,ids,hash}] of key.sets.entries()){
    assert.equal(serial,String(i+1).padStart(2,'0'))
    assert.equal(role,Math.floor(i/5)+1)
    const desc=fs.readFileSync(join(base,'skills',skill,'SKILL.md'),'utf8').split('\n')[2]
    assert.equal(ids.length,200)
    const lines=Array.from({length:20},(_,j)=>ids.slice(j*10,j*10+10).map((id,n)=>(n+1)+' '+byId.get(id).prompt).join('\n'))
    assert.equal(hash,digest(desc+'\n'+lines.map((text,n)=>'\n第'+(n+1)+'組\n'+text+'\n').join('')))
    const raw=fs.readFileSync(join(dir,'desk',serial+'.txt'),'utf8')
    answerHashes[serial]=digest(raw)
    const choices=decode(raw)
    ids.forEach((id,j)=>{
      assert.ok(!observed.has(id)&&byId.get(id).skill===skill)
      observed.set(id,choices[j])
    })
  }
  assert.equal(observed.size,3000)
  const rows=summarize(cases,observed)
  const counts={}
  for(const k of types){
    const items=rows.map(r=>r.counts[k])
    counts[k]=Object.fromEntries(['total','hits','matches'].map(key=>[key,items.reduce((sum,r)=>sum+r[key],0)]))
  }
  const differences=cases.filter(c=>observed.get(c.id)!==keyOf(c)).map(c=>({...c,choice:observed.get(c.id)}))
  return {scope:'説明文を示した適用判断の一括試験。各1回。実製品の発動記録ではない。',corpus,answerHashes,
    total:cases.length,counts,matching:cases.length-differences.length,rows,differences,publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(desk(),null,2))

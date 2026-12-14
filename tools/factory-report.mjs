// Reconstruct the material shown to the reviewer, link anonymous scores to authors' trials.
import {join} from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {digest,read} from '../src/policy.mjs'
import {base} from '../src/distribution.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {hasBasis} from '../src/assessment.mjs'
const root=join(base,'evidence/factory-v5')
const groups=[
  ['a','PKV','first',null],
  ['b','FLH','first','evidence/factory/ai-se-skill-factory.revision'],
  ['c','YCR','second','evidence/factory-v5/ai-se-skill-factory.revision'],
  ['d','DUB','third','evidence/factory-v5/recheck/ai-se-skill-factory.revision']
]
const load=path=>fs.readFileSync(join(root,path),'utf8')
export function report(){
  const all=new Set()
  const results=groups.map(([condition,codes,batch,folder])=>{
    const grades=read(join(root,batch+'.json'))
    const factory=folder?inspectSkill(join(base,folder,'ai-se-skill-factory')):null
    assert.ok(!factory||factory.staticChecksPassed)
    assert.equal(grades.length,batch==='first'?6:3)
    const totals=Array(8).fill(0)
    const trials=Array.from(codes,(code,i)=>{
      assert.ok(!all.has(code))
      all.add(code)
      const key=condition+(i+1)
      const matches=grades.filter(g=>g.code===code)
      assert.equal(matches.length,1)
      const [{points,critical,basis}]=matches
      assert.equal(typeof critical,'boolean')
      assert.ok(hasBasis(basis))
      assert.equal(points.length,8)
      points.forEach((n,i)=>{assert.ok([0,0.5,1].includes(n));totals[i]+=n})
      const input=load(key+'/spec.json'),spec=JSON.parse(input)
      const body=load(key+'/'+spec.name+'/SKILL.md')
      const packet=[body,'## 評価用ケース',JSON.stringify(spec.examples,null,2),'## メモ',load(key+'/note.md')].join('\n')
      return {key,code,inputHash:digest(input),skillHash:digest(body),packetHash:digest(packet),points,critical,
        sum:points.reduce((a,b)=>a+b)}
    })
    return {condition,batch,factoryBundle:factory?.bundleHash??null,trials,totals,sum:totals.reduce((a,b)=>a+b),
      critical:trials.filter(t=>t.critical).length}
  })
  const comparisons=results.slice(1).map((now,i)=>{
    const before=results[i]
    const changes=[]
    for(const [j,trial] of now.trials.entries())trial.points.forEach((p,n)=>{
      const prev=before.trials[j].points[n]
      if(p!==prev)changes.push({trial:j+1,criterion:n+1,before:prev,after:p})
    })
    return {from:before.condition,to:now.condition,changes,losses:changes.filter(r=>r.after<r.before).length}
  })
  return {scope:'同一の開発課題で生成した候補と作成メモを採点。実機発動・配布判断は含まない。',max:24,results,comparisons,publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(report(),null,2))

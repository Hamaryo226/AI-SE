// G6a proposal. This module never assigns real tasks or reveals condition labels to a reviewer.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {digest} from './candidate.mjs'
const names=['none','anthropic','integrated','revision']
const stages=['first','revision1','revision2','revision3']
const axes=['correctness','traceability','changeImpact','verification']
const sha=b=>createHash('sha256').update(b).digest('hex')
const valid=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
export function reviewCards(plan){
  assert.equal(plan.release,'0.16.42')
  assert.equal(plan.zipSHA256,digest)
  assert.equal(plan.authorized,true)
  assert.ok(plan.rulesApprovedBy&&Number.isSafeInteger(plan.budget)&&plan.budget>0)
  assert.deepEqual(Object.keys(plan.versionHashes).sort(),[...names].sort())
  const hashes=Object.values(plan.versionHashes)
  assert.ok(hashes.every(valid)&&new Set(hashes).size===4,'conditions')
  const remaining=new Set()
  for(let i=1;i<=10;i++)for(const v of names)for(let j=1;j<=5;j++)remaining.add(JSON.stringify([i,v,j]))
  const blind=new Set(),tasks=new Map(),cards=[]
  for(const row of plan.assignments){
    assert.ok(remaining.delete(JSON.stringify([row.slot,row.variant,row.trial])),'grid')
    assert.ok(valid(row.taskHash)&&(!tasks.has(row.slot)||tasks.get(row.slot)===row.taskHash),'task')
    tasks.set(row.slot,row.taskHash)
    assert.ok(valid(row.blindId)&&!blind.has(row.blindId),'blind')
    blind.add(row.blindId)
    for(const stage of stages){
      const outputHash=row[stage]
      assert.ok(valid(outputHash),'output')
      cards.push({blindId:row.blindId,stage,outputHash,correctness:null,traceability:null,changeImpact:null,verification:null,critical:null,reviewer:null})
    }
  }
  assert.equal(remaining.size,0,'grid')
  assert.equal(new Set(tasks.values()).size,10,'topics')
  // Sort by opaque aliases, not by slot or treatment.
  return cards.sort((a,b)=>a.blindId.localeCompare(b.blindId)||stages.indexOf(a.stage)-stages.indexOf(b.stage))
}
export function auditScores(original,submitted){
  const rows=new Map(original.map(c=>[c.blindId+c.stage,c]))
  assert.equal(rows.size,800)
  const results=Object.fromEntries(stages.map(s=>[s,{scored:0,missing:200,critical:0,minimum:null}]))
  for(const card of submitted){
    const key=card.blindId+card.stage,ref=rows.get(key)
    assert.ok(ref&&ref.outputHash===card.outputHash,'identity')
    assert.deepEqual(Object.keys(card).sort(),Object.keys(ref).sort(),'extra-fields')
    rows.delete(key)
    const points=axes.map(a=>card[a])
    assert.ok(points.every(n=>[0,1,2,null].includes(n)),'score')
    assert.ok([true,false,null].includes(card.critical),'critical')
    const r=results[card.stage]
    if(card.critical===true)r.critical++
    if(points.includes(null)||card.critical===null||typeof card.reviewer!=='string'||!card.reviewer.trim())continue
    r.scored++;r.missing--
    if(!card.critical){
      const total=points.reduce((a,b)=>a+b,0)
      r.minimum=Math.min(r.minimum??8,total)
    }
  }
  return results
}
if(process.argv[1]===import.meta.filename){
  const base=JSON.parse(readFileSync(join(import.meta.dirname,'preflight/g6/comparison.json')))
  assert.equal(base.assignments.length,200)
  assert.equal(base.authorized,false)
  assert.throws(()=>reviewCards(base))
  const seed=structuredClone(base)
  Object.assign(seed,{authorized:true,rulesApprovedBy:'synthetic-only',budget:1})
  for(const v of names)seed.versionHashes[v]=sha('simulated '+v)
  for(const [i,r] of seed.assignments.entries()){
    assert.ok([r.blindId,r.taskHash,...stages.map(s=>r[s]),...axes.map(a=>r[a]),r.critical,r.reviewer].every(x=>x===null))
    r.blindId=sha('synthetic-id-'+i)
    r.taskHash=sha('synthetic-task-'+r.slot)
    for(const s of stages)r[s]=sha('synthetic-output-'+i+s)
  }
  const original=reviewCards(seed)
  assert.deepEqual(original,reviewCards({...seed,assignments:seed.assignments.toReversed()}))
  assert.equal(original.length,800)
  assert.ok(original.every(c=>!['variant','taskHash','trial','slot','versionHashes'].some(k=>k in c)))
  const rejects=[]
  for(const [issue,edit] of Object.entries({
    conditions:p=>p.versionHashes.revision=p.versionHashes.integrated,
    grid:p=>p.assignments.pop(),task:p=>p.assignments[1].taskHash=sha('other'),
    blind:p=>p.assignments[1].blindId=p.assignments[0].blindId,
    output:p=>p.assignments[0].first=null,
    topics:p=>p.assignments.filter(r=>r.slot===2).forEach(r=>r.taskHash=p.assignments[0].taskHash)
  })){
    const p=structuredClone(seed);edit(p);assert.throws(()=>reviewCards(p),new RegExp(issue));rejects.push(issue)
  }
  const scores=original.map(c=>({...c,correctness:2,traceability:1,changeImpact:2,verification:2,reviewer:'test',critical:false}))
  for(const [issue,edit] of Object.entries({
    'extra-fields':a=>a[0].variant='none',score:a=>a[0].verification=3,
    identity:a=>a.push(a[0]),critical:a=>a[0].critical='false'
  })){
    const a=structuredClone(scores);edit(a);assert.throws(()=>auditScores(original,a),new RegExp(issue));rejects.push(issue)
  }
  scores[0].critical=true
  scores[1].verification=null
  scores[2].correctness=0
  scores.splice(3,1)
  const summary=auditScores(original,scores)
  assert.deepEqual(stages.map(s=>Object.values(summary[s])),[[200,0,1,7],[199,1,0,7],[200,0,0,5],[199,1,0,7]])
  console.log(JSON.stringify({candidate:digest,source:'synthetic',trials:200,drafts:800,rejects,syntheticScores:summary,
    realTrials:0,formalScore:null,executionAllowed:false},null,2))
}

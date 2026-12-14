import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {digest,parseJson} from '../src/policy.mjs'

const raw=key=>readFileSync(resolve(import.meta.dirname,key))
const json=key=>parseJson(raw(key))
const criteria=json('criteria.json')
const runs=['a','b','c']
const ids=criteria.map(k=>k.id)
const exact=(record,keys)=>{
  assert.ok(record&&typeof record==='object'&&!Array.isArray(record))
  assert.deepEqual(Object.keys(record).sort(),[...keys].sort())
}
function collect(prefix){
  return Object.fromEntries(runs.map(key=>[key,raw('evidence/'+prefix+'-'+key+'.md')]))
}

export function score(judges,reports=collect('response')){
  assert.equal(judges.length,2)
  for(const judge of judges)exact(judge,runs)
  assert.equal(ids.length,16)
  assert.equal(new Set(ids).size,ids.length)
  const major=criteria.filter(c=>c.critical).map(c=>c.id)
  assert.equal(major.length,9)
  return runs.map(key=>{
    const lines=reports[key].toString().trimEnd().split(/\r?\n/)
    const missing=[],disagreements=[]
    for(const judge of judges)exact(judge[key],ids)
    for(const id of ids){
      const checks=judges.map(judge=>{
        const item=judge[key][id]
        assert.ok(Array.isArray(item)&&item.length===3)
        const [hit,refs,reason]=item
        assert.equal(typeof hit,'boolean')
        assert.ok(typeof reason==='string'&&reason.trim())
        assert.ok(Array.isArray(refs)&&(!hit||refs.length))
        assert.equal(refs.length,new Set(refs).size)
        for(const n of refs)assert.ok(Number.isInteger(n)&&n>=1&&lines[n-1]?.trim(),[key,id,n].join('/'))
        return hit
      })
      if(checks[0]!==checks[1])disagreements.push(id)
      if(!checks.every(Boolean))missing.push(id)
    }
    const total=ids.length-missing.length
    const critical=major.filter(id=>!missing.includes(id)).length
    return {key,sha256:digest(reports[key]),missing,disagreements,critical:[critical,major.length],
      recall:[total,ids.length],precision:null,targetsMet:critical===major.length&&total*100>=ids.length*95,
      review:disagreements.length?'pending':'concordant',acceptance:'pending'}
  })
}

export function audit(){
  const before=raw('evidence/before.sha256').toString().trim().split(/\r?\n/)
  assert.deepEqual(before,['lookup/task.md','lookup/criteria.json','preview/skills/ai-se-impact/SKILL.md']
    .map(key=>digest(raw('../'+key))+'  '+key))
  const revised=raw('evidence/revised.sha256').toString().trim().split(/\r?\n/)
  assert.deepEqual(revised,['SKILL.md','references/classification.md','references/paths.md','assets/impact.csv']
    .map(name=>'lookup/proposal/ai-se-impact/'+name)
    .map(key=>digest(raw('../'+key))+'  '+key))
  const original=score([json('evidence/check-1.json'),json('evidence/check-2.json')])
  const retest=score([json('evidence/recheck-1.json'),json('evidence/recheck-2.json')],collect('retest'))
  assert.equal(new Set([...original,...retest].map(r=>r.sha256)).size,6)
  const detected=ids.map(id=>({id,original:original.filter(r=>!r.missing.includes(id)).length,
    retest:retest.filter(r=>!r.missing.includes(id)).length}))
  return {original,retest,detected,scope:'development',acceptance:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(audit(),null,2))

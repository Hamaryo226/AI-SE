// Recompute both frozen trials. No product, network, or model call.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read,digest,controlBytes} from '../src/policy.mjs'
import {prepare,anonymize} from '../evidence/quay/blind.mjs'
import {prepareRetry} from '../evidence/quay/retry/blind.mjs'
import {edit} from '../src/revision.mjs'
import {skillFiles,bundleHash} from '../src/skill-review.mjs'
import {versionOf} from '../src/skill-version.mjs'

const root=join(base,'evidence/quay')
const load=path=>read(join(root,path+'.json'))
const raw=path=>controlBytes(join(root,path))
const name='ai-se-migration'
const byId=(a,b)=>a.question.localeCompare(b.question,'en')||a.trial-b.trial

export function reconcile(rows,judges){
  assert.equal(judges.length,2)
  assert.notDeepEqual(...judges)
  const keys=rows.map(r=>r.code).sort()
  assert.equal(new Set(keys).size,rows.length)
  for(const doc of judges)assert.deepEqual(Object.keys(doc).sort(),keys)
  return rows.map(({code,question,arm,trial,id})=>{
    const votes=judges.map(doc=>doc[code])
    for(const vote of votes){
      assert.deepEqual(Object.keys(vote).sort(),['grade','reason'])
      assert.ok(['P','F','U','X'].includes(vote.grade))
      assert.ok(typeof vote.reason==='string'&&vote.reason.trim().length>=4)
    }
    const [a,b]=votes.map(v=>v.grade)
    return {code,question,arm,trial,id,grade:a==='X'||b==='X'?'X':a===b?a:'U',agree:a===b}
  })
}

export function summarize(rows,arm,questions){
  const group=rows.filter(r=>r.arm===arm).sort(byId)
  assert.deepEqual(group.map(r=>[r.question,r.trial]),questions.slice().sort().flatMap(q=>[1,2,3].map(t=>[q,t])))
  const counts=Object.fromEntries(['P','F','U','X'].map(v=>[v,group.filter(r=>r.grade===v).length]))
  assert.equal(Object.values(counts).reduce((a,b)=>a+b),group.length)
  return {counts,byQuestion:Object.fromEntries(questions.map(q=>[q,group.filter(r=>r.question===q).map(r=>r.grade).join('')])),
    allPassed:group.length>0&&counts.P===group.length,disagreements:group.filter(r=>!r.agree).length}
}

function versions(){
  const deployed=skillFiles(join(base,'skills',name))
  const current=raw('inputs/current.md')
  const proposal=raw('inputs/proposal.md')
  const retry=raw('retry/ai-se-migration.revision/ai-se-migration/SKILL.md')
  const final=raw('final/ai-se-migration.revision/ai-se-migration/SKILL.md')
  const previous=read(join(base,'src/reviewed-labels.json'))[name]
  const model=v=>bundleHash(new Map([...deployed,['SKILL.md',v]]))
  for(const [label,old] of [['0.16.10',current],['0.16.23',proposal],['0.16.24',retry]])assert.equal(previous[label],model(old))
  assert.equal(previous['0.16.25'],model(final))
  assert.deepEqual(deployed,skillFiles(join(root,'final/ai-se-migration.revision',name)))
  assert.equal(versionOf(current.toString()),'0.16.10')
  for(const [spec,target,label] of [[load('inputs/request'),proposal,'0.16.23'],[load('retry/request'),retry,'0.16.24'],[load('final/request'),final,'0.16.25']]){
    assert.equal(spec.name,name)
    assert.equal(digest(current),spec.baseHash)
    assert.equal(spec.baseBundleHash,model(current))
    assert.equal(versionOf(target.toString()),label)
    const {body,patch}=edit(current.toString(),name,spec.edits)
    assert.equal(body,target.toString())
    if(target!==proposal){
      const dir=(target===retry?'retry':'final')+'/ai-se-migration.revision'
      assert.equal(patch,raw(dir+'/changes.diff').toString())
      assert.equal(bundleHash(skillFiles(join(root,dir,name))),model(target))
      const review=load(dir+'/review')
      assert.deepEqual(review.bundles,{previous:model(current),candidate:model(target)})
      assert.equal(review.sha256,digest(target))
      assert.equal(review.caseHash,digest(JSON.stringify(spec.examples)))
    }
    const diff=body.split('\n').flatMap((v,i)=>v===current.toString().split('\n')[i]?[]:[i+1])
    assert.deepEqual(diff,[8,56])
  }
  return {...previous,'0.16.25':model(final)}
}
function assess(prefix,rows){
  const mixed=load(prefix+'mixed')
  assert.deepEqual(anonymize(rows),mixed)
  const votes=['one','two'].map(part=>load(prefix+'votes/'+part))
  return reconcile(rows,votes)
}
export function results(){
  const inventory=raw('files.sha256').toString()
  assert.equal(digest(inventory),'f427693930a1ba98f3c6a3f7288740770c93f9056a9382f16337dcd35763469e')
  for(const line of inventory.trim().split('\n')){
    const [hash,path]=line.split('  ')
    const bytes=raw(path)
    assert.equal(digest(bytes),hash,path)
    if(path.endsWith('.json'))read(join(root,path))
  }
  const initial=assess('',prepare())
  const retry=assess('retry/',prepareRetry())
  const latest=assess('final/',prepareRetry(true))
  const first=load('study/rules'),second=load('retry/rules')
  assert.equal(first.grading,second.grading)
  const d=Object.keys(load('study/cases').cases)
  const extra=Object.keys(load('retry/extra').cases)
  for(const key of d)assert.equal(first.criteria[key],second.criteria[key])
  assert.deepEqual(Object.keys(first.criteria),d)
  assert.deepEqual(Object.keys(second.criteria),[...d,...extra])
  const current=summarize(initial,'current',d)
  const proposal=summarize(initial,'proposal',d)
  const revision=summarize(retry,'revision',[...d,...extra])
  const final=summarize(latest,'final',[...d,...extra])
  const pairs=d.flatMap(question=>[1,2,3].map(trial=>{
    const pair={question,trial}
    for(const arm of ['current','proposal','revision','final']){
      const row=[...initial,...retry,...latest].find(r=>r.question===question&&r.arm===arm&&r.trial===trial)
      pair[arm]={code:row.code,grade:row.grade}
    }
    return pair
  }))
  return {bundles:versions(),current,proposal,revision,final,pairs,extra:[...retry,...latest].filter(r=>extra.includes(r.question)),
    observations:initial.length+retry.length+latest.length,humanAcceptance:'pending',productExecution:false}
}
if(import.meta.main)console.log(JSON.stringify(results(),null,2))

// Offline checks only. No host adapter or observation input.
import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {join} from 'node:path'
import {base,release} from '../refreshed/src/distribution.mjs'
import {read,digest} from '../refreshed/src/policy.mjs'
import {routingCases} from '../refreshed/src/routing-cases.mjs'
import {inspectSkill} from '../refreshed/src/skill-review.mjs'

const environments=['macos','windows'].flatMap(os=>
  ['codex-cli','claude-cli','vscode-copilot'].map(product=>os+'-'+product))
const sizes={positive:80,negative:80,ambiguous:20,compound:20}
const expected={positive:true,negative:false,ambiguous:null,compound:true}
const hash=value=>digest(JSON.stringify(value))
const key=c=>c.expected===null?'clarify':c.expected?'selected':'other'

function catalog(){
  const cases=routingCases(),skills=readdirSync(join(base,'skills')).sort()
  const bundles=read(join(base,'test/bundles.json'))
  const groups=Object.groupBy(cases,c=>c.skill)
  assert.equal(skills.length,15)
  assert.deepEqual(Object.keys(groups).sort(),skills)
  assert.deepEqual(Object.keys(bundles).sort(),skills)
  assert.equal(cases.length,3000)
  assert.equal(new Set(cases.map(c=>c.id)).size,3000)
  assert.equal(new Set(cases.map(c=>c.prompt)).size,3000)
  for(const skill of skills){
    const info=inspectSkill(join(base,'skills',skill))
    assert.ok(info.staticChecksPassed)
    assert.equal(info.bundleHash,bundles[skill])
    const kinds=Object.groupBy(groups[skill],c=>c.kind)
    for(const [kind,n] of Object.entries(sizes))assert.equal(kinds[kind]?.length,n)
    for(const c of groups[skill]){
      assert.ok(c.id.startsWith(skill+'-'+c.kind+'-'))
      assert.equal(c.expected,expected[c.kind])
      assert.ok(c.prompt.trim()&&!c.prompt.includes(c.reason))
      assert.doesNotMatch(c.prompt.normalize('NFKC'),/ai[ _-]*se|SKILL\.md|positive|negative|ambiguous|compound/iu)
    }
  }
  return {groups,skills,corpus:hash(cases),build:hash(bundles)}
}

// One skill, one environment, one trial. Absence of evidence is not a negative.
export function summarize(rows,observed){
  const groups=Object.groupBy(rows,c=>c.kind),counts={}
  assert.equal(rows.length,200)
  assert.equal(new Set(rows.map(c=>c.skill)).size,1)
  const ids=new Set(rows.map(c=>c.id))
  assert.equal(ids.size,rows.length)
  for(const id of observed.keys())assert.ok(ids.has(id))
  for(const [kind,total] of Object.entries(sizes)){
    assert.equal(groups[kind]?.length,total)
    let hits=0,matches=0,missing=0
    for(const c of groups[kind]){
      const choice=observed.get(c.id)??null
      assert.ok([null,'selected','other','clarify'].includes(choice))
      if(choice===null)missing++
      if(choice==='selected')hits++
      if(choice===key(c))matches++
    }
    counts[kind]={total,hits,matches,missing,rate:missing?null:hits/total,agreement:missing?null:matches/total}
  }
  const pending=Object.values(counts).reduce((sum,c)=>sum+c.missing,0)
  const failed=[]
  if(counts.positive.hits+counts.positive.missing<76)failed.push('O07')
  if(counts.negative.hits>4)failed.push('O08')
  return {counts,pending,failed,threshold:failed.length?false:pending?null:true}
}

export function routing(){
  const {groups,skills,corpus,build}=catalog()
  const runs=new Set(),cells=[]
  for(const environment of environments)for(const trial of [1,2,3])for(const skill of skills){
    const rows=groups[skill]
    for(const c of rows)runs.add(environment+'/'+trial+'/'+c.id)
    cells.push({environment,trial,skill,rows})
  }
  assert.equal(cells.length,270)
  assert.equal(runs.size,54000)

  // Change just one cell, leaving the other 269 perfect.
  const focus=cells.at(-1)
  const kinds=Object.groupBy(focus.rows,c=>c.kind)
  const perfect=rows=>new Map(rows.map(c=>[c.id,key(c)]))
  const others=cells.slice(0,-1).map(c=>summarize(c.rows,perfect(c.rows)))
  const sample=perfect(focus.rows)
  function replay(){
    const last=summarize(focus.rows,sample)
    const results=[...others,last]
    const average=kind=>results.reduce((sum,r)=>sum+r.counts[kind].hits,0)/(sizes[kind]*results.length)
    return {target:results.some(r=>r.threshold===false)?false:results.some(r=>r.pending)?null:true,
      averageWouldPass:results.some(r=>r.pending)?null:average('positive')>=0.95&&average('negative')<=0.05}
  }
  for(let i=0;i<4;i++){
    sample.set(kinds.positive[i].id,'other')
    sample.set(kinds.negative[i].id,'selected')
  }
  const boundary=replay()
  sample.set(kinds.positive[4].id,'other')
  const missed=replay()
  sample.set(kinds.positive[4].id,'selected')
  sample.set(kinds.negative[4].id,'selected')
  const falseTrigger=replay()
  sample.set(kinds.negative[4].id,'other')
  sample.set(kinds.ambiguous[0].id,'selected')
  sample.set(kinds.compound[0].id,'clarify')
  const diagnostics=summarize(focus.rows,sample)
  sample.delete(kinds.negative[0].id)
  const incomplete=replay()
  sample.set(kinds.positive[4].id,'other')
  const failedDespiteMissing=replay()
  return {scope:'plan-and-synthetic',release,corpus,build,skills:skills.length,cases:3000,
    perSkill:{...sizes},environments:[...environments],trials:3,cells:cells.length,perEnvironment:9000,planned:runs.size,
    synthetic:{boundary,missed,falseTrigger,incomplete,failedDespiteMissing,diagnostics:{target:diagnostics.threshold,
      ambiguous:diagnostics.counts.ambiguous,compound:diagnostics.counts.compound}},
    completed:0,pending:runs.size,triggerTarget:null,field:'未検証',publicationApproved:false}
}

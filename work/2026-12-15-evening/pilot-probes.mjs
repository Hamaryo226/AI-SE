import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {digest} from './candidate.mjs'
import {inspect} from './pilot-check.mjs'
const hash=s=>createHash('sha256').update(s).digest('hex')
const path=join(import.meta.dirname,'preflight/g6/pilot.json')
const bytes=readFileSync(path)
const form=JSON.parse(bytes)
const blank=inspect(form)
assert.deepEqual(blank.issues,['authorization','missing'])
assert.deepEqual([blank.filled,blank.notObserved],[0,72])
const plans={}
for(const os of ['macos','windows'])for(const product of ['claude-cli','codex-cli','vscode-copilot']){
  const env=os+'-'+product
  const rows=form.rows.filter(r=>r.environment===env)
  assert.equal(rows.length,12)
  const prompts=new Set(rows.map(r=>r.prompt))
  assert.equal(prompts.size,4)
  for(const [i,p] of [...prompts].entries())for(const trial of [1,2,3]){
    const matches=rows.filter(r=>r.prompt===p&&r.trial===trial)
    assert.equal(matches.length,1)
    assert.equal(matches[0].id,'pilot-'+env+'-'+(i+1)+'-'+trial)
  }
  const sample={model:'synthetic',environmentHash:hash(env),approvalId:'not-a-real-approval-'+env,permittedScopeHash:hash('scope-'+env),currency:'JPY'}
  plans[env]={...sample,start:'2026-01-01T00:00:00.000Z',end:'2026-01-02T00:00:00.000Z',ceilingMicros:121,ceilingMs:241,stage:'pilot',zipSHA256:digest}
  for(const row of rows)Object.assign(row,sample,{loaded:[],quality:false,costMicros:10,elapsedMs:20,observedScopeHash:sample.permittedScopeHash,
    at:plans[env].start,evidenceSHA256:hash('synthetic '+row.id)})
}
assert.equal(new Set(form.rows.map(r=>r.prompt)).size,4)
form.recorded=72
form.authorized=true
const control=inspect(form,plans)
assert.deepEqual(control.issues,[])
assert.equal(control.filled,72)
assert.equal(control.notObserved,0)
const probes={
  version:f=>f.release='0.16.41',authorization:f=>f.authorized=false,unexpected:f=>f.rows[0].id='main-1',
  duplicate:f=>f.rows[0]=f.rows[1],assignment:f=>f.rows[0].trial=2,
  missing:f=>f.rows[0].loaded=null,loading:f=>f.rows[0].loaded=['ai-se-unlisted'],proof:f=>f.rows[0].evidenceSHA256=f.rows[1].evidenceSHA256,
  environment:f=>f.rows[0].environmentHash=f.rows.at(-1).environmentHash,approval:f=>f.rows[0].approvalId='other',
  window:f=>f.rows[0].at='2026-01-02T00:00:00.000Z',scope:f=>f.rows[0].observedScopeHash=hash('other'),
  units:f=>f.rows[0].costMicros=-1,'cost-stop':f=>f.rows[0].costMicros++,'time-stop':f=>f.rows[0].elapsedMs++,
  count:f=>f.recorded=71,'incomplete-grid':f=>f.rows.pop(),'no-plan':(f,p)=>delete p[f.rows[0].environment],
  'main-overlap':(f,p,questions)=>questions.push('　'+f.rows[0].prompt.normalize('NFD')+' ')
}
const failures={}
for(const [issue,edit] of Object.entries(probes)){
  const copy=structuredClone(form),plan=structuredClone(plans),other=[]
  edit(copy,plan,other)
  const result=inspect(copy,plan,other)
  assert.ok(result.issues.includes(issue),issue)
  assert.equal(result.executionAllowed,false)
  assert.equal(result.mainCredit,0)
  failures[issue]=result.issues
}
assert.deepEqual(readFileSync(path),bytes)
console.log(JSON.stringify({digest,source:'synthetic-only',blank,control,failures,observedPilotRuns:0,observedMainRuns:0},null,2))

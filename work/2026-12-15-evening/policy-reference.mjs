// T-02: independent, manually enumerated expectations for a tightly scoped A01 fixture.
import {strict as assert} from 'node:assert'
import {mkdtempDisposableSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {candidate,digest} from './candidate.mjs'
using tmp=mkdtempDisposableSync(join(tmpdir(),'AI-SE-A01-'))
const cwd=join(tmp.path,'candidate'),project=join(tmp.path,'sample')
candidate(cwd)
const policies=join(project,'.ai-se','policies')
mkdirSync(policies,{recursive:true})
const hash=b=>createHash('sha256').update(b).digest('hex')
const json=v=>JSON.stringify(v)
const field=(name,value)=>hash(json([name,value]))
const methods=['node --version','pwd']
const sources={
  organization:{commands:field('commands',methods),denyTools:field('denyTools',['tool-a']),parallel:field('parallel','needed')},
  customer:{commands:field('commands',['pwd']),parallel:field('parallel','off')},
  project:null,sprint:null
}
const expected={commands:['pwd'],destinations:[],classes:['synthetic'],packages:[],denyTools:['tool-a'],
  parallel:'off',conflicts:[],format:'ai-se/policy/v2',sources}
const canonical=hash(json(expected))
const restricted=structuredClone(expected)
restricted.sources.organization.commands=field('commands',['pwd'])
const hidden=hash(json(restricted))
const conflict=structuredClone(expected)
conflict.conflicts=['sprint.commands','sprint.parallel']
conflict.sources.sprint={commands:field('commands',['node --version']),parallel:field('parallel','active')}
conflict.commands=[]
const disputed=hash(json(conflict))
assert.equal(new Set([canonical,hidden,disputed]).size,3)
const put=(name,data)=>writeFileSync(join(policies,name+'.json'),json(data))
const initial={commands:['pwd','node --version','pwd'],denyTools:['Tool-A'],parallel:'needed'}
put('organization',initial)
put('customer',{commands:['pwd'],parallel:'off'})
function run(status,...args){
  const r=spawnSync(process.execPath,['ai-se.mjs',...args],{cwd,encoding:'utf8'})
  assert.equal(r.status,status,r.stderr+r.stdout)
  return JSON.parse(r.stdout)
}
const path=join(tmp.path,'snapshot.json')
const baseline=run(0,'policy-snapshot',project,path)
assert.equal(baseline.policyHash,canonical)
assert.equal(baseline.sha256,hash(readFileSync(path)))
const results=[]
function check(status,policyHash,effectiveChanges,changedLayers,conflicts){
  const report=run(status==='hold'?2:0,'policy-diff',project,path,baseline.sha256)
  assert.equal(report.status,status)
  assert.equal(report.baseline,canonical)
  assert.equal(report.policyHash,policyHash)
  assert.equal(run(0,'identity',project).policyHash,policyHash)
  assert.deepEqual(report.effectiveChanges.toSorted(),effectiveChanges)
  assert.deepEqual(report.changedLayers.toSorted(),changedLayers)
  assert.deepEqual(report.conflicts.toSorted(),conflicts)
  assert.deepEqual([report.approvalTransferred,report.executionAllowed,report.humanAcceptance],[false,false,'pending'])
  assert.equal(hash(readFileSync(path)),baseline.sha256)
  results.push({status,policyHash,effectiveChanges,changedLayers,conflicts})
}
check('same',canonical,[],[],[])
put('organization',{parallel:'needed',denyTools:['tool-a'],commands:methods})
check('equivalent',canonical,[],[],[])
put('organization',{...initial,commands:['pwd']})
check('hold',hidden,[],['organization'],[])
put('organization',initial)
put('sprint',{commands:['node --version'],parallel:'active'})
check('hold',disputed,['commands'],['sprint'],['sprint.commands','sprint.parallel'])
// Corrupt only the temporary copy. Both routes agree on a wrong value.
const pathPolicy=join(cwd,'src/policy.mjs')
const src=readFileSync(pathPolicy,'utf8')
const bad=src.replace('policyHash = policy => digest(JSON.stringify(policy))',"policyHash = policy => 'a'.repeat(64)")
assert.notEqual(bad,src)
writeFileSync(pathPolicy,bad)
const mutant=join(tmp.path,'unreliable.json')
const shared=run(0,'policy-snapshot',project,mutant)
const identity=run(0,'identity',project)
assert.equal(identity.policyHash,shared.policyHash)
assert.notEqual(identity.policyHash,disputed)
writeFileSync(pathPolicy,src)
assert.equal(run(0,'identity',project).policyHash,disputed)
console.log(JSON.stringify({digest,results,control:{wrongValuesAgree:true,detectedByIndependentReference:true,restored:true},productRuns:0},null,2))

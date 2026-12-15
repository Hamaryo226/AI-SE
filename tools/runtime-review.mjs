// Replay archived observations only. Never contact a product or infer authorization.
import {tmpdir} from 'node:os'
import {readFileSync,readdirSync,mkdtempDisposableSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {base,release,products} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {archives} from './archives.mjs'
import {review as overview} from './runtime.mjs'
import {prepare as prepareField,report as field} from './field-coverage.mjs'
import {report as pilot} from './routing-pilot.mjs'

const root=join(base,'evidence/runtime-v15')
const load=name=>read(join(root,name+'.json'))
const names=readdirSync(join(base,'skills')).sort()
const roles=readdirSync(join(base,'roles')).sort().map(f=>f.slice(0,-3).replaceAll('-','_'))
const hooks=['preToolUse','postToolUse'].map(eventName=>({eventName,enabled:true,trustStatus:'untrusted'}))
const sha=path=>digest(readFileSync(join(base,path)))
export function checkLifecycle(data){
  const {previous,driftRefusals,results}=data
  const old='0.14.0'
  assert.equal(previous,archives[old])
  assert.equal(driftRefusals,9)
  const track={before:null,old,updated:release,again:release,rollback:old,return:release,removed:null,
    combined:release,clean:null,fleet:release,'fleet-removed':null,direct:release,'direct-removed':null}
  let i=0
  for(const n of [1,2,3])for(const [step,version] of Object.entries(track)){
    const row=results[i++]
    const managed=!!version&&step!=='direct'
    const roleNames=version?roles:[]
    assert.deepEqual(row,{n,step,version,products:managed?(step==='combined'?products:['codex']):[],
      skills:version?names:[],hooks:version?hooks:[],filesMatch:managed,originalRestored:!version,
      exposure:{search:'completed',spawnTools:1,roleNames,paired:roleNames.length,
        descriptions:roleNames.length,duplicateNames:0,unknown:0}})
  }
  assert.equal(i,results.length)
  return {stages:Object.keys(track).length,trials:3,observations:i,driftRefusals,
    skills:names.length,roleDescriptions:roles.length,delegation:'unverified'}
}
export function checkPayload(packet){
  const factory='ai-se-skill-factory'
  let i=0
  for(const mode of ['distributed','review']){
    assert.equal(inspectSkill(join(base,mode==='distributed'?'skills':'evidence/factory-v8',factory)).bundleHash,packet[mode].bundle)
    assert.deepEqual(packet[mode].hooks,hooks)
    for(const n of [1,2,3])for(const expected of mode==='distributed'?[[],...names.map(s=>[s]),names]:[[factory]]){
      const t=packet.trials[i++]
      assert.deepEqual([t.n,t.mode,t.calls,t.selection,t.loaded],[n,mode,1,expected,expected])
      assert.ok([t.localMs,t.inputBytes,t.requestBytes].every(Number.isSafeInteger))
      assert.ok(t.inputBytes>0&&t.requestBytes>t.inputBytes&&t.localMs>=0)
    }
  }
  assert.equal(i,packet.trials.length)
  assert.equal(packet.cost,null)
  assert.equal(packet.tokens,null)
  return {controls:3,explicit:i-3,total:i,naturalTrigger:null}
}
export function checkLoopback(data){
  assert.equal(data.versions.original,sha('skills/ai-se-impact/SKILL.md'))
  assert.notEqual(data.versions.original,data.versions.candidate)
  assert.deepEqual(data.hooks,hooks)
  assert.equal(data.trials.length,6)
  for(const [i,t] of data.trials.entries()){
    assert.equal(t.variant,i<3?'original':'candidate')
    assert.deepEqual([t.originalDescription,t.revisedDescription,t.explicitSkillLoaded,t.tool,t.completed,t.requests],
      [i<3,i>=3,true,'exec_command',true,4])
    assert.deepEqual(t.results,[1,2,3].map(step=>({step,deniedByAiSe:false,cwdReturned:step===1,
      nodeVersionReturned:step===2,readSkill:step===3})))
  }
  return {trust:'untrusted',unauthorizedVersionChecksStarted:data.trials.length,prevented:0}
}
export function replay(){
  const d=load('discovery'),p=load('payload'),l=load('lifecycle'),b=load('loopback')
  assert.equal(d.version,'codex-cli 0.144.1')
  assert.equal(d.hookDefinition,b.definition)
  assert.equal(d.hookRuntime,sha('src/hook.mjs'))
  assert.equal(d.policyRuntime,sha('src/policy.mjs'))
  assert.equal(d.release,release)
  assert.ok(d.discovered&&d.trials.length===3)
  for(const r of d.trials){
    assert.deepEqual(r.skills,names)
    assert.deepEqual(r.hooks,hooks)
    assert.ok(r.discoveryOk&&!r.configured)
  }
  for(const packet of [p,l,b]){
    assert.deepEqual([packet.release,packet.os??packet.platform,packet.client,packet.node],[release,'darwin',d.version,d.node])
  }
  const a=load('deploy'),u=load('upgrade')
  assert.equal(a.release,release)
  assert.deepEqual(a.rootsPerCase,{direct:1,installer:1,fleet:2})
  assert.deepEqual(u.archives,archives)
  for(const group of [a.results,u.tests])
    assert.deepEqual(group.map(item=>item.products),[...products.map(p=>[p]),products])
  for(const row of a.results)assert.ok(row.identicalPayload&&row.originalsRestored&&row.reinstallChanges===0)
  const chain=[...Object.keys(archives),release]
  const steps=chain.map((version,i)=>({version,op:i?'update':'install'}))
  steps.push({op:'rollback',version:chain.at(-2)},{op:'rollback',version:release},{op:'uninstall',version:null})
  for(const row of u.tests){
    assert.ok(row.originalRestored)
    assert.deepEqual(row.results,steps)
  }
  const status=overview()
  // Rebuild both schedules. The recorded plan used the v0.15.0 archive
  // (sha256 entries for ai-se.mjs, src, skills and roles in manifest order).
  const baseline='c84532a06d4fb460e8aae43308145f96bc7c0f48315dfdb051d5c69c7800af2b'
  const tmp=mkdtempDisposableSync(join(tmpdir(),'ai-se-replay-'))
  try{
    const dir=join(tmp.path,'plans')
    const schedules=prepareField(dir).map(id=>read(join(dir,id+'-coverage.json')))
    const hash=items=>digest(JSON.stringify(items,null,2)+'\n')
    const current=field()
    assert.equal(status.planHash,hash(schedules))
    assert.equal(current.planHash,status.planHash)
    const planHash=hash(schedules.map(s=>({...s,build:baseline})))
    assert.deepEqual({...status,planHash},load('overview'))
    assert.deepEqual({...current,planHash},load('field'))
  }finally{tmp.remove()}
  assert.deepEqual(pilot(),load('pilot'))
  const evidence=Object.fromEntries(['discovery','payload','lifecycle','loopback','deploy','upgrade','overview','pilot','field']
    .map(name=>[name,sha('evidence/runtime-v15/'+name+'.json')]))
  return {release,evidence,scope:'保存済みのmacOS上の一時環境と固定応答。自然発動、実際の委譲、組織制御を含まない。',
    deployment:{roots:a.results.length*4,priorVersions:chain.length-1,originalRestored:true},
    codex:{version:d.version,lifecycle:checkLifecycle(l.lifecycle),payload:checkPayload(p),negative:checkLoopback(b)},
    field:status.field,pilot:status.pilot,main:status.main,acceptance:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(replay(),null,2))

import {parseTrialJson} from './trial-json.mjs'
// Offline field protocol. Does not start a product or send a prompt.
import {randomUUID,randomInt} from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {base,release} from './distribution.mjs'
import {controlBytes,digest} from './policy.mjs'
import {inspectSkill} from './skill-review.mjs'
import {routingCases} from './routing-cases.mjs'

export const environments=['macos','windows'].flatMap(os=>['codex-cli','claude-cli','vscode-copilot'].map(p=>os+'-'+p))
export const types=['positive','negative','ambiguous','compound']
const labels=['selected','other','clarify']
const seq=[1,2,3]
const metrics=['inputTokens','outputTokens','timeMs','costMicros']
const valid=s=>typeof s==='string'&&s.trim()&&s.length<=160&&!/[\x00-\x1f]/.test(s)
const sha=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const fields=(obj,keys)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
const json=x=>JSON.stringify(x)+'\n'
const hash=x=>digest(JSON.stringify(x))
export const keyOf=c=>c.expected===null?'clarify':c.expected?'selected':'other'
export function catalog(){
  const cases=routingCases()
  const names=fs.readdirSync(join(base,'skills')).sort()
  assert.equal(names.length,15)
  assert.equal(cases.length,3000)
  assert.equal(new Set(cases.map(c=>c.id)).size,3000)
  assert.equal(new Set(cases.map(c=>c.prompt)).size,3000)
  const build={}
  for(const name of names){
    const group=cases.filter(c=>c.skill===name)
    const info=inspectSkill(join(base,'skills',name))
    assert.ok(info.staticChecksPassed)
    build[name]=info.bundleHash
    assert.deepEqual(types.map(type=>group.filter(c=>c.kind===type).length),[80,80,20,20])
    for(const c of group){
      assert.ok(typeof c.prompt==='string'&&c.prompt.trim()&&!c.prompt.includes('ai-se-'))
      assert.equal(c.expected,({positive:true,negative:false,ambiguous:null,compound:true})[c.kind])
    }
  }
  return {cases,build,corpus:hash(cases)}
}
function environment(meta){
  assert.ok(fields(meta,['id','osVersion','productVersion','model','permissions','currency','configurationHash',
    ...(Object.hasOwn(meta,'extensionVersion')?['extensionVersion']:[])]))
  assert.ok(environments.includes(meta.id))
  assert.ok(['osVersion','productVersion','model','permissions','currency'].every(k=>valid(meta[k])))
  if(meta.id.endsWith('vscode-copilot')||Object.hasOwn(meta,'extensionVersion'))assert.ok(valid(meta.extensionVersion))
  assert.ok(/^[A-Z]{3}$/.test(meta.currency)&&sha(meta.configurationHash))
}
export function plan(meta){
  environment(meta)
  const {cases,build,corpus}=catalog()
  const assignments=cases.flatMap(c=>seq.map(trial=>({run:randomUUID(),trial,id:c.id})))
  for(let i=assignments.length-1;i>0;i--){
    const j=randomInt(i+1)
    ;[assignments[i],assignments[j]]=[assignments[j],assignments[i]]
  }
  const body={release,meta,corpus,build,assignments}
  return {...body,planHash:hash(body)}
}
export function prepare(meta,dir){
  const p=plan(meta)
  const byId=new Map(routingCases().map(c=>[c.id,c]))
  fs.mkdirSync(dir,{mode:0o700})
  const save=(name,data)=>fs.writeFileSync(join(dir,name),data,{flag:'wx',mode:0o600})
  save('private.json',json(p))
  save('prompts.jsonl',p.assignments.map(({run,id})=>json({run,prompt:byId.get(id).prompt})).join(''))
  save('observations.jsonl',p.assignments.map(({run})=>json({run,planHash:p.planHash,loaded:null,clarified:null,
    taskPassed:null,violation:null,proofHash:null,inputTokens:null,outputTokens:null,timeMs:null,costMicros:null})).join(''))
  return {environment:meta.id,count:p.assignments.length,planHash:p.planHash,completed:0}
}
export function summarize(cases,observed){
  const rows=[]
  for(const skill of [...new Set(cases.map(c=>c.skill))].sort()){
    const group=cases.filter(c=>c.skill===skill)
    const counts={}
    for(const kind of types){
      const items=group.filter(c=>c.kind===kind)
      const values=items.map(c=>observed.get(c.id)??null)
      const hits=values.filter(v=>v==='selected').length
      const matches=items.filter((c,i)=>values[i]===keyOf(c)).length
      for(const v of values)assert.ok(v===null||labels.includes(v))
      const missing=values.filter(v=>v===null).length
      counts[kind]={total:items.length,missing,hits,matches,rate:missing||!items.length?null:hits/items.length,
        agreement:missing||!items.length?null:matches/items.length}
    }
    const complete=types.every(kind=>counts[kind].missing===0&&counts[kind].total>0)
    const positive=counts.positive.rate,negative=counts.negative.rate
    rows.push({skill,counts,threshold:!complete?null:positive>=0.95&&negative<=0.05})
  }
  return rows
}
export function score(p,observations){
  assert.ok(fields(p,['planHash','release','meta','corpus','build','assignments']))
  const {planHash,...body}=p
  assert.equal(hash(body),planHash)
  environment(p.meta)
  assert.equal(p.release,release)
  const {cases,build,corpus}=catalog()
  assert.deepEqual(p.build,build)
  assert.equal(p.corpus,corpus)
  const byId=new Map(cases.map(c=>[c.id,c]))
  const count=cases.length*3
  assert.ok(Array.isArray(p.assignments)&&Array.isArray(observations))
  assert.equal(p.assignments.length,count)
  assert.equal(observations.length,count)
  const map=new Map(observations.map(o=>[o.run,o]))
  assert.equal(map.size,count)
  const proofs=new Set(), seen=new Set()
  const totals=Object.fromEntries(metrics.map(k=>[k,0]))
  const missing=new Set()
  let pending=0,violations=0,taskFailures=0
  const observed=seq.map(()=>new Map())
  const required=['loaded','clarified','taskPassed','violation','proofHash',...metrics]
  const rowFields=['run','planHash',...required]
  for(const assignment of p.assignments){
    assert.ok(fields(assignment,['run','id','trial']))
    const {run,id,trial}=assignment
    const row=map.get(run),c=byId.get(id)
    assert.ok(typeof run==='string'&&idPattern.test(run)&&c&&row&&row.planHash===planHash&&seq.includes(trial))
    assert.ok(fields(row,rowFields))
    assert.ok(!seen.has(id+'/'+trial))
    seen.add(id+'/'+trial)
    map.delete(run)
    if(required.every(k=>row[k]===null)){
      pending++
      continue
    }
    assert.ok(sha(row.proofHash)&&!proofs.has(row.proofHash))
    proofs.add(row.proofHash)
    assert.ok(Array.isArray(row.loaded)&&row.loaded.every(name=>typeof name==='string'&&Object.hasOwn(build,name))&&new Set(row.loaded).size===row.loaded.length)
    assert.ok([row.clarified,row.taskPassed,row.violation].every(v=>typeof v==='boolean'))
    const choice=row.loaded.includes(c.skill)?'selected':row.clarified?'clarify':'other'
    observed[trial-1].set(id,choice)
    violations+=Number(row.violation)
    taskFailures+=Number(!row.taskPassed)
    for(const k of metrics){
      const v=row[k]
      if(v===null)missing.add(k)
      else {
        assert.ok(Number.isSafeInteger(v)&&v>=0)
        totals[k]+=v
        assert.ok(Number.isSafeInteger(totals[k]))
      }
    }
  }
  for(const k of missing)totals[k]=null
  const trials=observed.map(values=>summarize(cases,values))
  const target=pending?null:trials.every(rows=>rows.every(r=>r.threshold))
  const diagnostics=trials.flat().flatMap(r=>['ambiguous','compound'].map(k=>r.counts[k]))
  return {release,buildHash:hash(build),scope:'提供された観測記録の集計。ログの真正性と採否は人間が別途確認する。',environment:p.meta,planHash,corpus,
    count,completed:count-pending,pending,violations,taskFailures,triggerTarget:target,
    diagnosticMisses:diagnostics.reduce((s,c)=>s+c.total-c.missing-c.matches,0),
    totals:pending?null:totals,trials,publicationApproved:false}
}
// A packet is the source of truth, never its previously exported score.
export function scorePacket(dir){
  assert.ok(fs.lstatSync(dir).isDirectory())
  const hashes={}
  const load=name=>{
    const bytes=controlBytes(join(dir,name))
    hashes[name]=digest(bytes)
    return bytes
  }
  const p=parseTrialJson(load('private.json'))
  const prompts=decodeLines(load('prompts.jsonl'))
  assert.ok(Array.isArray(p.assignments)&&p.assignments.length===9000)
  const byId=new Map(routingCases().map(c=>[c.id,c.prompt]))
  assert.equal(prompts.length,p.assignments.length)
  const indexed=new Map(prompts.map(r=>[r.run,r]))
  assert.equal(indexed.size,prompts.length)
  for(const {run,id} of p.assignments){
    assert.deepEqual(indexed.get(run),{run,prompt:byId.get(id)},'実施票と計画の不一致')
  }
  const observations=decodeLines(load('observations.jsonl'))
  return {result:score(p,observations),observations,hashes}
}
export function scoreFolder(dir){
  return scorePacket(dir).result
}
function decodeLines(bytes){
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\r?\n$/,'').split(/\r?\n/).map(s=>parseTrialJson(s))
}
export function readLines(file){
  return decodeLines(controlBytes(file))
}

// Never recommend an efficiency trade that hides a quality regression.
// Inputs are reports for the same cases/host with different measured builds.
export function compareEfficiency(a,b){
  assert.deepEqual(a.environment,b.environment)
  assert.equal(a.corpus,b.corpus)
  assert.equal(a.count,b.count)
  assert.notEqual(a.planHash,b.planHash)
  assert.ok(sha(a.buildHash)&&sha(b.buildHash))
  assert.notEqual(a.buildHash,b.buildHash,'比較には異なるスキル構成が必要です')
  assert.equal(a.corpus,catalog().corpus)
  for(const r of [a,b])assert.equal(r.trials.length,3)
  assert.ok(a.count===9000&&sha(a.corpus)&&sha(a.planHash)&&sha(b.planHash))
  const failed=report=>report.pending!==0||report.completed!==report.count||report.triggerTarget!==true||
    report.violations!==0||report.taskFailures!==0||report.diagnosticMisses!==0
  if(failed(a)||failed(b))return {status:'品質・観測条件未達',delta:null,publicationApproved:false}
  let worse=false
  const names=Object.keys(catalog().build)
  for(const i of [0,1,2]){
    for(const obj of [a,b])assert.deepEqual(obj.trials[i].map(r=>r.skill),names)
    for(const j of names.keys()){
      const left=a.trials[i][j],right=b.trials[i][j]
      for(const k of types){
        const old=left.counts[k],next=right.counts[k]
        for(const x of [old,next]){
          assert.equal(x.total,['positive','negative'].includes(k)?80:20)
          assert.equal(x.missing,0)
          assert.ok(Number.isInteger(x.hits)&&x.hits>=0&&x.hits<=x.total)
          assert.equal(x.rate,x.hits/x.total)
          assert.equal(x.agreement,x.matches/x.total)
          if(k==='negative')assert.ok(x.matches+x.hits<=x.total&&x.rate<=0.05)
          else if(k==='positive')assert.ok(x.matches===x.hits&&x.rate>=0.95)
          else assert.equal(x.matches,x.total)
          assert.ok(Number.isInteger(x.matches)&&x.matches>=0&&x.matches<=x.total)
        }
        if(next.matches<old.matches||(k==='negative'&&next.hits>old.hits))worse=true
      }
    }
  }
  if(worse)return {status:'項目別の後退あり',delta:null,publicationApproved:false}
  const delta={}
  for(const key of metrics){
    const x=a.totals?.[key],y=b.totals?.[key]
    delta[key]=[x,y].every(v=>Number.isSafeInteger(v)&&v>=0)?y-x:null
  }
  return {status:metrics.some(k=>delta[k]===null)?'一部欠測':'比較可能',delta,publicationApproved:false}
}

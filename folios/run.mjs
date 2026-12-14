// Stage only the pinned artifacts. Nothing is installed and no agent is invoked.
import assert from 'node:assert/strict'
import {join,dirname} from 'node:path'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {sha,file,decode,pack} from '../audit/package.mjs'
import {regression} from './regression.mjs'
const [mode='check',target,...tail]=process.argv.slice(2)
assert.ok(['report','check','pack'].includes(mode)&&tail.length===0&&(mode==='pack')===!!target)
const items=new Map(),root=dirname(import.meta.dirname)
function load(key,pin){
  const path=join(root,key)
  assert.equal(fs.realpathSync(path),path)
  assert.ok(!items.has(key))
  const raw=file(path)
  if(pin)assert.equal(sha(raw),pin,key)
  items.set(key,raw)
  return raw
}
const previous='AI-SE-0.16.37-dials.zip'
const evidence=decode(load(previous,'40eec2e0c141b1bd7052434f530e199b789cdf9e766f528c713996633d8cd2c2'))
const preview=decode(evidence.get('AI-SE-0.16.35-preview.zip'))
const guide='ai-se-skill-factory',body='skills/'+guide+'/SKILL.md'
const proposal='dials/repaired/'+guide+'.revision/'+guide+'/'
assert.ok(load('audit/package.mjs').equals(evidence.get('audit/package.mjs')))
function lines(b){
  return b.toString().trimEnd().split('\n').map(s=>{
    const match=s.match(/^([0-9a-f]{64})  ((?:folios|dials)\/[A-Za-z0-9_./-]+)$/)
    assert.ok(match&&!match[2].includes('..'))
    return [match[2],match[1]]
  })
}
for(const [k,pin] of lines(load('folios/inventory.sha256','81696e141d47ab9d5a82a39961ddfb8bc14026e065f3748c3586f7e83e81dc96'))){
  assert.ok(k.startsWith('folios/'))
  load(k,pin)
}
load('folios/run.mjs')
load('folios/README.md')
for(const [key,b] of items)if(key.endsWith('.sha256')){
  for(const [k,pin] of lines(b))assert.equal(sha(items.get(k)??evidence.get(k)),pin,k)
}
using tmp=fs.mkdtempDisposableSync(join(tmpdir(),'配布 判定-'))
const home=fs.realpathSync(tmp.path),dir=join(home,'独立 照合')
const staged=new Map()
function stage(key,raw){
  const path=join(dir,key)
  fs.mkdirSync(dirname(path),{recursive:true})
  fs.writeFileSync(path,raw,{mode:0o600,flag:'wx'})
  staged.set(key,raw)
}
for(const [k,b] of items)stage(k,b)
const changed=[]
for(const [k,b] of preview){
  stage('ridge/'+k,b)
  const alt=k.startsWith('skills/'+guide+'/')?evidence.get(proposal+k.slice(('skills/'+guide+'/').length)):b
  if(!b.equals(alt))changed.push(k)
  stage('trial/'+k,alt)
}
assert.deepEqual(changed,[body])
for(const k of evidence.keys())if(k.startsWith(proposal))assert.ok(staged.has('trial/skills/'+guide+'/'+k.slice(proposal.length)))
const result=JSON.parse(execFileSync(process.execPath,['folios/measure.mjs'],{
  cwd:dir,encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024,
  env:{PATH:process.env.PATH,HOME:home,TMP:home,TEMP:home,TMPDIR:home,SystemRoot:process.env.SystemRoot}}))
const checks=regression(dir,home)
for(const [k,b] of staged)assert.ok(b.equals(file(join(dir,k))),k)
for(const [k,b] of items)assert.ok(b.equals(file(join(root,k))),k)
const raw=Buffer.from(JSON.stringify({...result,changed,checks,inventory:Object.fromEntries([...items].map(([k,v])=>[k,sha(v)]))},null,2)+'\n')
const path='folios/results.json'
if(mode==='report')fs.writeFileSync(join(root,path),raw,{flag:'wx',mode:0o600})
else assert.ok(load(path).equals(raw),path)
if(mode==='pack'){
  const zip=pack(new Map([...items].sort(([a],[b])=>a<b?-1:1)))
  assert.deepEqual(decode(zip),items)
  fs.writeFileSync(target,zip,{flag:'wx',mode:0o600})
  console.log(JSON.stringify({files:items.size,sha256:sha(zip)}))
}else console.log(JSON.stringify({passed:result.passed,trials:result.result.trials.map(t=>[t.draft,t.original,t.changed,t.review]),memos:result.memos.map(m=>[m.draft,m.cases.length,m.ok]),checks:checks.trials.length,first:checks.trials[0]}))

// Archived author/reader sessions are observations. This program never launches an AI product.
import assert from 'node:assert/strict'
import {join,dirname} from 'node:path'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {sha,file,decode,pack} from '../audit/package.mjs'
const [mode='check',destination,...tail]=process.argv.slice(2)
assert.ok(['check','report','pack'].includes(mode)&&tail.length===0&&(mode==='pack')===!!destination)
const base=dirname(import.meta.dirname),items=new Map()
function load(key,pin){
  const path=join(base,key)
  assert.equal(fs.realpathSync(path),path)
  const b=file(path)
  if(pin)assert.equal(sha(b),pin,key)
  assert.ok(!items.has(key))
  items.set(key,b)
  return b
}
const previous=decode(load('AI-SE-0.16.39-retake.zip','e6151794af47a680b38c614924c1e1c2fbf2a8733a36edf2247ac05a67999493'))
assert.ok(load('audit/package.mjs').equals(previous.get('audit/package.mjs')))
const current=decode(previous.get('AI-SE-0.16.35-preview.zip'))
const manifest=load('ruling/inventory.sha256','bd111f6abd96820950e57755ab3a6097ec94ab4dc826fd602e0c5521da6f5d00').toString().trimEnd().split('\n')
for(const line of manifest){
  const [pin,key]=line.split('  ')
  assert.match(pin,/^[a-f0-9]{64}$/)
  assert.match(key,/^ruling\/[a-zA-Z0-9_.\/-]+$/)
  assert.ok(!key.includes('..'))
  load(key,pin)
}
load('ruling/README.md')
load('ruling/run.mjs')
const tests=['retake/test.mjs','ruling/flow.test.mjs','ruling/control.test.mjs']
for(const [key,b] of items){
  if(!key.startsWith('ruling/')||!key.endsWith('.sha256')||key==='ruling/inventory.sha256')continue
  for(const line of b.toString().trimEnd().split('\n')){
    const [pin,path]=line.split('  ')
    const raw=items.get(path)??previous.get(path)
    assert.equal(sha(raw),pin,path)
  }
}
using temp=fs.mkdtempDisposableSync(join(tmpdir(),'交換受付 点検-'))
const home=fs.realpathSync(temp.path),dir=join(home,'照合 用')
function save(k,b){
  const path=join(dir,k)
  fs.mkdirSync(dirname(path),{recursive:true})
  fs.writeFileSync(path,b,{mode:0o600,flag:'wx'})
}
for(const entry of items)save(...entry)
for(const [k,b] of previous)if(!items.has(k))save(k,b)
for(const [k,b] of current)save('ridge/'+k,b)
function run(...args){
  const p=spawnSync(process.execPath,args,{cwd:dir,timeout:90000,maxBuffer:8*1024*1024,encoding:'utf8',
    env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:home,TMP:home,TEMP:home,TMPDIR:home}})
  if(p.status!==0)throw Error(p.error?.message||p.stderr.slice(0,1200)||p.stdout.match(/not ok [\s\S]{1,1400}/)?.[0]||p.stdout.slice(-900))
  return p.stdout
}
const replay=JSON.parse(run('retake/measure.mjs'))
assert.equal(JSON.stringify(replay,null,2)+'\n',previous.get('retake/results.json').toString())
const report=JSON.parse(run('ruling/measure.mjs'))
const outputs=new Map([['ruling/results.json',Buffer.from(JSON.stringify(report,null,2)+'\n')]])
save('ruling/results.json',outputs.get('ruling/results.json'))
const passes=[]
for(let i=0;i<3;i++){
  const tap=run('--test','--test-reporter=tap',...tests)
  const log=tap.split(/\r?\n/).filter(k=>/^ok \d+ - /.test(k))
  assert.ok(log.length>0&&!log.some(k=>/# (SKIP|TODO)/.test(k)))
  for(const name of ['pass','fail','tests','skipped','cancelled','todo']){
    const value=tap.match(new RegExp('^# '+name+' ([0-9]+)$','m'))?.[1]
    assert.equal(Number(value),['pass','tests'].includes(name)?log.length:0)
  }
  passes.push({count:log.length,hash:sha(log.join('\n'))})
  assert.deepEqual(passes[0],passes.at(-1))
}
for(const [k,b] of previous)assert.ok(file(join(dir,k)).equals(b),k)
for(const [k,b] of current)assert.ok(file(join(dir,'ridge',k)).equals(b),k)
for(const [k,b] of items)assert.ok(file(join(base,k)).equals(b),k)
const inventory={}
for(const [k,b] of [...items,...outputs]){
  assert.ok(file(join(dir,k)).equals(b),k)
  inventory[k]=sha(b)
}
outputs.set('ruling/proof.json',Buffer.from(JSON.stringify({inventory,passes},null,2)+'\n'))
if(mode==='report')for(const k of outputs.keys())assert.ok(!fs.existsSync(join(base,k)),k)
for(const [k,b] of outputs){
  if(mode==='report')fs.writeFileSync(join(base,k),b,{flag:'wx',mode:0o600})
  else assert.ok(load(k).equals(b),k)
}
if(mode==='pack'){
  const zip=pack(new Map([...items].sort(([a],[b])=>a<b?-1:1)))
  assert.deepEqual(decode(zip),items)
  fs.writeFileSync(destination,zip,{flag:'wx',mode:0o600})
  console.log(JSON.stringify({count:items.size,sha256:sha(zip)}))
}else console.log(JSON.stringify({passes,summary:report.summary,recovered:report.recovered,regressed:report.regressed,passed:report.passed,arrays:report.trials.map(t=>[t.original.exact,t.extra.exact])}))

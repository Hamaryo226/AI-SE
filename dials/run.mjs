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
const preview='AI-SE-0.16.35-preview.zip'
const current=decode(load(preview,'35a38021f2dc850a1fc5cd732de6697ba7031b1bbbe434674cf09638e77f95f1'))
load('audit/package.mjs','c5ae5a037c1d498b2834e6e1fda521ba81f8ef318694c5380f1f3108d765f704')
load('chain/ledger.json','37ecf8ceb2466385768a01b6b5c9093ecbf191716f8b92a9452c5032230c0fff')
load('chain/summary.json','6cecf0fbcfa352a3d5f892507b59d200f75725d9c8dd9cfcd84c8aef7d5fab99')
load('chain/table.mjs','fc025ac3509455e92550d4277ba14bf6b6028c01326046b5799c16e3c66f05e6')
const manifest=load('dials/inventory.sha256','8d713f8afc394d7bb9fd11b73dc4865ccb360900dd626dfa45c22f72172ff140').toString().trimEnd().split('\n')
for(const line of manifest){
  const [pin,key]=line.split('  ')
  assert.match(pin,/^[a-f0-9]{64}$/)
  assert.match(key,/^dials\/[a-zA-Z0-9_.\/-]+$/)
  assert.ok(!key.includes('..'))
  load(key,pin)
}
load('dials/README.md')
load('dials/run.mjs')
const tests=[...items.keys()].filter(k=>k.endsWith('.test.mjs')).sort()
assert.ok(tests.length>=3)
for(const [key,b] of items){
  if(!key.startsWith('dials/')||!key.endsWith('.sha256')||key==='dials/inventory.sha256')continue
  for(const line of b.toString().trimEnd().split('\n')){
    const [pin,path]=line.split('  ')
    const raw=path.startsWith('ridge/')?current.get(path.slice(6)):items.get(path)
    assert.equal(sha(raw),pin,path)
  }
}
using temp=fs.mkdtempDisposableSync(join(tmpdir(),'保守料 点検-'))
const home=fs.realpathSync(temp.path),dir=join(home,'照合 用')
function save(k,b){
  const path=join(dir,k)
  fs.mkdirSync(dirname(path),{recursive:true})
  fs.writeFileSync(path,b,{mode:0o600,flag:'wx'})
}
for(const entry of items)save(...entry)
for(const [k,b] of current)save('ridge/'+k,b)
function run(...args){
  const p=spawnSync(process.execPath,args,{cwd:dir,timeout:90000,maxBuffer:8*1024*1024,encoding:'utf8',
    env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:home,TMP:home,TEMP:home,TMPDIR:home}})
  if(p.status!==0)throw Error(p.error?.message||p.stderr.slice(0,1200)||p.stdout.match(/not ok [\s\S]{1,1400}/)?.[0]||p.stdout.slice(-900))
  return p.stdout
}
const report=JSON.parse(run('dials/measure.mjs'))
const outputs=new Map(['summary.json','results.json','ledger.csv','ledger.json'].map(k=>['dials/'+k,file(join(dir,'dials',k))]))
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
for(const [k,b] of current)assert.ok(file(join(dir,'ridge',k)).equals(b),k)
for(const [k,b] of items)assert.ok(file(join(base,k)).equals(b),k)
const inventory={}
for(const [k,b] of [...items,...outputs]){
  assert.ok(file(join(dir,k)).equals(b),k)
  inventory[k]=sha(b)
}
outputs.set('dials/proof.json',Buffer.from(JSON.stringify({inventory,passes},null,2)+'\n'))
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
}else console.log(JSON.stringify({...report,passes}))

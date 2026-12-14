import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {file,pack,decode,sha} from '../audit/package.mjs'

const base=dirname(import.meta.dirname)
const proof='duties/results.json'
const [mode='check',dest,...extra]=process.argv.slice(2)
assert.ok(!extra.length&&['report','check','pack'].includes(mode)&&(mode==='pack')===!!dest)
function load(k){
  const path=join(base,k)
  assert.equal(fs.realpathSync(path),path)
  return file(path)
}
function snapshot(){
  const entries=new Map()
  const walk=dir=>{
    for(const entry of fs.readdirSync(join(base,dir),{withFileTypes:true})){
      const path=dir+'/'+entry.name
      if(entry.isDirectory())walk(path)
      else if(path!==proof){
        assert.ok(entry.isFile(),path)
        entries.set(path,load(path))
      }
    }
  }
  walk('summit')
  walk('duties')
  const helper='audit/package.mjs'
  entries.set(helper,load(helper))
  assert.equal(sha(entries.get(helper)),'c5ae5a037c1d498b2834e6e1fda521ba81f8ef318694c5380f1f3108d765f704')
  const list=[...entries.keys()].sort()
  assert.equal(new Set(list.map(k=>k.toLowerCase())).size,list.length)
  const prior='summit/evidence/local.json'
  assert.equal(sha(entries.get(prior)),'078ac488350f918f2d4082d53640b5f837c08baeb7f8c63fcda9a76a42f72937')
  const {sha256}=JSON.parse(entries.get(prior))
  assert.deepEqual(list.filter(k=>k.startsWith('summit/')),[...Object.keys(sha256).map(k=>'summit/'+k),prior].sort())
  for(const [k,h] of Object.entries(sha256))assert.equal(sha(entries.get('summit/'+k)),h,k)
  const files=['README.md','interface.md','run.mjs','study.mjs','cli.mjs','check.mjs',
    'cli.test.mjs','matrix.test.mjs','paired.test.mjs','independence.test.mjs',
    'examples/spec.json','examples/read.json','examples/change.json','examples/paired.json']
  assert.deepEqual(list.filter(k=>k.startsWith('duties/')),files.map(k=>'duties/'+k).sort())
  return new Map(list.map(k=>[k,entries.get(k)]))
}
const inputs=snapshot()
using area=fs.mkdtempDisposableSync(join(tmpdir(),'AI-SE 分担-'))
const home=fs.realpathSync(area.path),dir=join(home,'検査')
for(const [k,b] of inputs){
  const path=join(dir,k)
  fs.mkdirSync(dirname(path),{recursive:true})
  fs.writeFileSync(path,b,{flag:'wx',mode:0o600})
}
function run(...args){
  const proc=spawnSync(process.execPath,args,{cwd:dir,timeout:180000,encoding:'utf8',maxBuffer:8*1024*1024,
    env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TMPDIR:home,TEMP:home,TMP:home,HOME:home,USERPROFILE:home}})
  if(proc.status!==0)throw Error(proc.error?.message||proc.stderr.slice(0,1200)||proc.stdout.match(/not ok [\s\S]{1,1100}/)?.[0]||proc.stdout.slice(-850))
  return proc.stdout
}
const tests=[...inputs.keys()].filter(k=>k.startsWith('duties/')&&k.endsWith('.test.mjs'))
const passes=[]
let study
for(let n=0;n<3;n++){
  const current=JSON.parse(run('duties/study.mjs'))
  if(n===0)study=current
  assert.deepEqual(current,study)
  const text=run('--test','--test-reporter=tap',...tests)
  const lines=text.split(/\r?\n/).filter(s=>/^ok \d+ - /.test(s))
  assert.ok(lines.length>=24&&!lines.some(s=>/# (SKIP|TODO)/.test(s)))
  for(const key of ['pass','tests','fail','cancelled','todo','skipped']){
    assert.equal(Number(text.match(new RegExp('^# '+key+' (\\d+)$','m'))?.[1]),['pass','tests'].includes(key)?lines.length:0)
  }
  passes.push({count:lines.length,fingerprint:sha(Buffer.from(lines.join('\n')))})
  assert.deepEqual(passes[0],passes.at(-1))
}
assert.deepEqual(snapshot(),inputs)
for(const [k,b] of inputs)assert.ok(file(join(dir,k)).equals(b),k)
const inventory=Object.fromEntries([...inputs].filter(([k])=>!k.startsWith('summit/')||k==='summit/evidence/local.json').map(([k,b])=>[k,sha(b)]))
const bytes=Buffer.from(JSON.stringify({...study,passes,inventory},null,2)+'\n')
if(mode==='report')fs.writeFileSync(join(base,proof),bytes,{flag:'wx',mode:0o600})
else assert.ok(load(proof).equals(bytes),'再計算結果が一致しません')
if(mode==='pack'){
  inputs.set(proof,bytes)
  const zip=pack(new Map([...inputs].sort(([a],[b])=>a<b?-1:1)))
  assert.deepEqual(decode(zip),inputs)
  fs.writeFileSync(dest,zip,{mode:0o600,flag:'wx'})
  console.log(JSON.stringify({sha256:sha(zip),files:inputs.size}))
}
console.log(JSON.stringify({counts:study.counters,passes,publicationApproved:false}))

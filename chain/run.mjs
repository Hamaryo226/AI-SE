// Reconstruct inputs from pinned archives; never test in a live worktree.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {file,sha,pack,decode} from '../audit/package.mjs'

const [mode='check',dest,...tail]=process.argv.slice(2)
assert.ok(['check','report','pack'].includes(mode)&&!tail.length&&(mode==='pack')===!!dest)
const root=dirname(import.meta.dirname)
const files=new Map()
function load(key,pin){
  const path=join(root,key)
  assert.equal(fs.realpathSync(path),path)
  const data=file(path)
  if(pin)assert.equal(sha(data),pin,key)
  assert.ok(!files.has(key))
  files.set(key,data)
  return data
}
const previews=JSON.parse(load('chain/previews.json','c1e11434f68bc80eb25d115bb324e2052dec4d1d413004822b56f858320a920b'))
assert.equal(Object.keys(previews).length,25)
for(const [key,pin] of Object.entries(previews))load(key,pin)
load('AI-SE-0.16.33-roster.zip','9267cd83ae68b5708c76d4fdb8b9453d8e930a95203dd7310cfa798b593ee68e')
load('audit/package.mjs','c5ae5a037c1d498b2834e6e1fda521ba81f8ef318694c5380f1f3108d765f704')
load('coverage/evidence/ledger.json','f09b5b547c96015c3337f3ed55f8d283d044cb89640ebcadfcb899be97ca1b33')
const tests=['roles','recovery','ledger'].map(k=>'chain/'+k+'.test.mjs')
for(const name of ['README.md','recovery.md','roles.md','run.mjs','table.mjs','ledger.mjs','security.mjs',
    'sprint.mjs','delivery.mjs','measure.mjs','recovery.mjs','roles.mjs'])load('chain/'+name)
for(const key of tests)load(key)
using area=fs.mkdtempDisposableSync(join(tmpdir(),'AI-SE 再試験-'))
const home=fs.realpathSync(area.path),dir=join(home,'照合 用')
function save(key,data){
  const path=join(dir,key)
  fs.mkdirSync(dirname(path),{recursive:true})
  fs.writeFileSync(path,data,{flag:'wx',mode:0o600})
}
for(const [key,data] of files)save(key,data)
const prev=decode(files.get('AI-SE-0.15.0-preview.zip'))
for(const key of ['src/sprint-assurance.mjs','tools/continuity.mjs','tools/parallel-work.mjs',
                  'tools/parallel-worker.mjs','tools/migration-recovery.mjs'])save(key,prev.get(key))
const ridge=decode(files.get('AI-SE-0.16.35-preview.zip'))
for(const [k,data] of ridge)save('ridge/'+k,data)
const older=decode(files.get('AI-SE-0.16.29-preview.zip'))
const fixed=items=>[...items.keys()].filter(k=>/^(skills|roles)\//.test(k)||k==='src/payload.json').sort()
assert.deepEqual(fixed(ridge),fixed(older))
for(const k of fixed(older))assert.ok(ridge.get(k).equals(older.get(k)),k)
const run=(...args)=>{
  const p=spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8',timeout:180000,maxBuffer:12*1024*1024,
    env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:home,TEMP:home,TMP:home,TMPDIR:home}})
  if(p.status!==0)throw Error(p.error?.message||p.stderr.slice(0,1400)||p.stdout.match(/not ok [\s\S]{1,1400}/)?.[0]||p.stdout.slice(-800))
  return p.stdout
}
const total=JSON.parse(run('chain/measure.mjs'))
const keys=['observations.json','recovery.json','ledger.json','ledger.csv','summary.json'].map(k=>'chain/'+k)
const outputs=new Map(keys.map(k=>[k,file(join(dir,k))]))
const passes=[]
for(let i=0;i<3;i++){
  const tap=run('--test','--test-reporter=tap',...tests)
  const names=tap.split(/\r?\n/).filter(k=>/^ok \d+ - /.test(k))
  assert.ok(names.length&&!names.some(k=>/# (SKIP|TODO)/.test(k)))
  for(const key of ['pass','tests','fail','skipped','todo','cancelled']){
    assert.equal(Number(tap.match(new RegExp('^# '+key+' ([0-9]+)$','m'))?.[1]),['pass','tests'].includes(key)?names.length:0)
  }
  passes.push({tests:names.length,hash:sha(names.join('\n'))})
  assert.deepEqual(passes[0],passes.at(-1))
}
const inventory={}
for(const [k,b] of files){
  assert.ok(file(join(root,k)).equals(b)&&file(join(dir,k)).equals(b),k)
  inventory[k]=sha(b)
}
for(const [k,b] of ridge)assert.ok(file(join(dir,'ridge',k)).equals(b),k)
for(const [k,b] of outputs){
  assert.ok(file(join(dir,k)).equals(b),k)
  inventory[k]=sha(b)
}
outputs.set('chain/proof.json',Buffer.from(JSON.stringify({passes,inventory},null,2)+'\n'))
if(mode==='report')for(const key of outputs.keys())assert.ok(!fs.existsSync(join(root,key)),key)
for(const [key,b] of outputs){
  if(mode==='report')fs.writeFileSync(join(root,key),b,{flag:'wx',mode:0o600})
  else assert.ok(load(key).equals(b),key)
}
if(mode==='pack'){
  const zip=pack(new Map([...files].sort(([a],[b])=>a<b?-1:1)))
  assert.deepEqual(decode(zip),files)
  fs.writeFileSync(dest,zip,{flag:'wx',mode:0o600})
  console.log(JSON.stringify({sha256:sha(zip),count:files.size,size:zip.length,total}))
}else console.log(JSON.stringify({total,passes}))

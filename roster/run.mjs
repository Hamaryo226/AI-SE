import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {decode,file,pack,sha,candidate,extract} from '../audit/package.mjs'

const [mode='check',dest,...rest]=process.argv.slice(2)
assert.ok(!rest.length&&['check','pack','report'].includes(mode)&&(mode==='pack')===!!dest)
const base=dirname(import.meta.dirname)
const entries=new Map()
function load(k,pin){
  const path=join(base,k)
  assert.equal(fs.realpathSync(path),path)
  const b=file(path)
  if(pin)assert.equal(sha(b),pin,k)
  assert.ok(!entries.has(k))
  entries.set(k,b)
  return b
}
const prior='AI-SE-0.16.32-revisit.zip'
const revisit=decode(load(prior,'ba2d40ddd3e2b36986ff2b8b2fc55292bf6f8c8bb46994fa5679c3a155de6fc4'))
load('audit/package.mjs',sha(revisit.get('audit/package.mjs')))
function records(key,pin,count){
  const lines=load('roster/'+key+'.sha256',pin).toString().trimEnd().split('\n')
  assert.equal(lines.length,count)
  for(const line of lines){
    const [hash,k]=line.split('  ')
    assert.match(hash,/^[0-9a-f]{64}$/)
    assert.match(k,/^roster\/(inputs|votes|answers|packets)\/[a-zA-Z0-9]+\.(json|md)$/)
    load(k,hash)
  }
}
records('inputs','31c3c8269f91e1c8405be0c8d4e11db30f967ef464f0fd1b81b9c230a7258852',6)
records('records','9a8bc6be6a8c34d27ba7560df11ca32c228611d99fde156fee8dd2e5cb1379f7',18)
for(const name of ['README.md','run.mjs','input.mjs','desk.mjs','ledger.mjs','contracts.mjs','view.mjs','ledger.test.mjs','contracts.test.mjs'])load('roster/'+name)

using area=fs.mkdtempDisposableSync(join(tmpdir(),'AI-SE 役割-'))
const home=fs.realpathSync(area.path),dir=join(home,'原票検査')
const json=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
function save(k,b){
  const path=join(dir,k)
  fs.mkdirSync(dirname(path),{recursive:true})
  fs.writeFileSync(path,b,{flag:'wx',mode:0o600})
}
const horizon=decode(revisit.get('AI-SE-0.16.31-horizon.zip'))
const ascent=decode(horizon.get('AI-SE-0.16.30-ascent.zip'))
let layer=ascent
for(const key of ['26-reassess','22-appraisal','10-recheck','4-coverage','3-qualification','2-trials','1-review'])
  layer=decode(layer.get('AI-SE-0.16.'+key+'.zip'))
extract(decode(layer.get(candidate)),dir)
for(const [k,b] of decode(ascent.get('AI-SE-0.16.29-preview.zip')))save('summit/'+k,b)
for(const [k,b] of revisit)if(k.startsWith('revisit/'))save(k,b)
save('horizon/table.mjs',horizon.get('horizon/table.mjs'))
for(const [k,b] of entries)if(k.startsWith('roster/'))save(k,b)
const run=(...args)=>{
  const p=spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,
    env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:home,TMPDIR:home,TEMP:home,TMP:home}})
  if(p.status!==0)throw Error(p.error?.message||p.stderr.slice(0,1300)||p.stdout.match(/not ok [\s\S]{1,1350}/)?.[0]||p.stdout.slice(-640))
  return p.stdout
}
const measured=JSON.parse(run('roster/ledger.mjs'))
save('measured.json',json(measured))
const passes=[]
for(let i=0;i<3;i++){
  const tap=run('--test','--test-reporter=tap','roster/ledger.test.mjs','roster/contracts.test.mjs')
  const lines=tap.split(/\r?\n/).filter(s=>/^ok \d+ - /.test(s))
  assert.ok(lines.length&&!lines.some(s=>/# (SKIP|TODO)/.test(s)))
  for(const field of ['tests','pass','fail','cancelled','skipped','todo']){
    const actual=Number(tap.match(new RegExp('^# '+field+' (\\d+)$','m'))?.[1])
    assert.equal(actual,['tests','pass'].includes(field)?lines.length:0)
  }
  passes.push({count:lines.length,fingerprint:sha(Buffer.from(lines.join('\n')))})
  assert.deepEqual(passes[0],passes.at(-1))
}
const csv=run('--input-type=module','-e',"import {table} from './horizon/table.mjs';import fs from 'node:fs';const {result,rows}=JSON.parse(fs.readFileSync('measured.json'));process.stdout.write(table({summary:result.summary,rows}))")
const html=run('roster/view.mjs')
const inventory={}
for(const [k,b] of entries){
  assert.ok(file(join(base,k)).equals(b),k)
  inventory[k]=sha(b)
}
const {result,rows}=measured
const outputs={'results.json':json({...result,inventory,passes}),'ledger.json':json(rows),'ledger.csv':Buffer.from(csv),'roles.html':Buffer.from(html)}
for(const [k,b] of Object.entries(outputs)){
  const path='roster/'+k
  if(mode==='report')fs.writeFileSync(join(base,path),b,{flag:'wx',mode:0o600})
  else assert.ok(load(path).equals(b),path)
}
if(mode==='pack'){
  const zip=pack(new Map([...entries].sort(([a],[b])=>a<b?-1:1)))
  assert.deepEqual(decode(zip),entries)
  fs.writeFileSync(dest,zip,{flag:'wx',mode:0o600})
  console.log(JSON.stringify({sha256:sha(zip),files:entries.size}))
}
console.log(JSON.stringify({total:result.summary.total,passes,publicationApproved:false}))

import fs from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {decode,file,pack,sha,candidate,extract} from '../audit/package.mjs'

const [mode='check',dest,...rest]=process.argv.slice(2)
assert.ok(!rest.length&&['check','pack','report'].includes(mode)&&(mode==='pack')===!!dest)
const base=dirname(import.meta.dirname)
const source='AI-SE-0.16.31-horizon.zip'
const data=new Map()
function load(k,pin){
  const path=join(base,k)
  assert.equal(fs.realpathSync(path),path)
  const b=file(path)
  if(pin)assert.equal(sha(b),pin,k)
  assert.ok(!data.has(k))
  data.set(k,b)
  return b
}
const old=decode(load(source,'bb42c01fe964862616dab7db9acca7034f1e89edb90b90a455081ded51100f7c'))
load('audit/package.mjs',sha(old.get('audit/package.mjs')))
const records=load('revisit/records.sha256','69365cc4c3d1f232f2888860a0616dd979afe0c1d0d9117a104707d9577df2c5')
for(const line of records.toString().trimEnd().split('\n')){
  const [pin,k]=line.split('  ')
  assert.match(k,/^revisit\/(packet|(?:input|reviews|answers)\/[a-z0-9]+)\.(json|md)$/)
  load(k,pin)
}
for(const key of ['README.md','run.mjs','grade.mjs','grade.test.mjs'])load('revisit/'+key)
using temp=fs.mkdtempDisposableSync(join(tmpdir(),'AI-SE 再開-'))
const home=fs.realpathSync(temp.path),dir=join(home,'検査')
function put(path,b){
  const p=join(dir,path)
  fs.mkdirSync(dirname(p),{recursive:true})
  fs.writeFileSync(p,b,{flag:'wx',mode:0o600})
}
const ascent=decode(old.get('AI-SE-0.16.30-ascent.zip'))
let layer=ascent
for(const key of ['26-reassess','22-appraisal','10-recheck','4-coverage','3-qualification','2-trials','1-review'])
  layer=decode(layer.get('AI-SE-0.16.'+key+'.zip'))
extract(decode(layer.get(candidate)),dir)
assert.deepEqual(file(join(dir,'evidence/continuity-v12/task.md')),data.get('revisit/input/task.md'))
for(const [k,b] of decode(ascent.get('AI-SE-0.16.29-preview.zip')))put('summit/'+k,b)
for(const [k,b] of old)if(k.startsWith('horizon/'))put(k,b)
for(const [k,b] of data)if(k.startsWith('revisit/'))put(k,b)
const run=(...args)=>execFileSync(process.execPath,args,{cwd:dir,encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024,
  env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:home,TMPDIR:home,TEMP:home,TMP:home}})
const tests=[]
for(let n=0;n<3;n++){
  const text=run('--test','--test-reporter=tap','revisit/grade.test.mjs')
  assert.match(text,/# tests 4\r?\n# suites 0\r?\n# pass 4\r?\n# fail 0\r?\n# cancelled 0\r?\n# skipped 0\r?\n# todo 0/)
  tests.push(sha(Buffer.from(text.split(/\r?\n/).filter(l=>/^ok \d+ - /.test(l)).join('\n'))))
}
assert.equal(new Set(tests).size,1)
const results=JSON.parse(run('revisit/grade.mjs'))
const prior=JSON.parse(old.get('horizon/evidence/results.json'))
const rows=JSON.parse(old.get('horizon/evidence/ledger.json'))
assert.equal(sha(Buffer.from(JSON.stringify(rows))),prior.ledgerHash)
const group=structuredClone(prior.group),total=structuredClone(prior.total)
for(const [i,entry] of results.delta.entries()){
  const row=rows.find(r=>r.id===entry.id)
  assert.equal(row.id,'REC-0'+(13+i))
  assert.ok(row.ok===null&&row.area==='recovery'&&!row.also)
  Object.assign(row,{ok:entry.ok,source:'要約からの再開試験',scope:results.scope,refs:['revisit/results.json#/delta/'+i]})
  for(const g of [total,group.find(x=>x.key===row.area)]){
    g.pending--
    g[entry.ok?'pass':'fail']++
  }
}
for(const [v,field] of [[false,'fail'],[true,'pass'],[null,'pending']]){
  assert.equal(total[field],rows.filter(r=>r.ok===v).length)
  for(const g of group)assert.equal(g[field],rows.filter(r=>r.area===g.key&&r.ok===v).length)
}
const pending=rows.filter(r=>r.ok===null).map(r=>r.id)
const summary={total,group,pending,ledgerHash:sha(Buffer.from(JSON.stringify(rows))),previous:prior.ledgerHash}
const json=x=>Buffer.from(JSON.stringify(x,null,2)+'\n')
put('current.json',json({summary,rows}))
const csv=run('--input-type=module','-e',"import {table} from './horizon/table.mjs';import fs from 'node:fs';process.stdout.write(table(JSON.parse(fs.readFileSync('current.json'))))")
for(const [k,b] of data)assert.ok(file(join(base,k)).equals(b),k)
const outputs={'results.json':json({...results,summary,tests}),'ledger.json':json(rows),'ledger.csv':Buffer.from(csv)}
for(const [k,b] of Object.entries(outputs)){
  const name='revisit/'+k
  if(mode==='report')fs.writeFileSync(join(base,name),b,{flag:'wx',mode:0o600})
  else assert.ok(load(name).equals(b),name)
}
if(mode==='pack'){
  const bytes=pack(new Map([...data].sort(([a],[b])=>a<b?-1:1)))
  assert.deepEqual(decode(bytes),data)
  fs.writeFileSync(dest,bytes,{flag:'wx',mode:0o600})
  console.log(sha(bytes))
}
console.log(JSON.stringify({total,publicationApproved:false}))

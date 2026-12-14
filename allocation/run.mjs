// Node 24. Verify the exact local evidence set before replaying in isolation.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {sha,pack,decode,file} from '../audit/package.mjs'
const base=dirname(import.meta.dirname)
const pinned={
  'audit/package.mjs':'c5ae5a037c1d498b2834e6e1fda521ba81f8ef318694c5380f1f3108d765f704',
  'harbor/src/policy.mjs':'cfca449d33aa0a10ea5c108bcdaa70a7c3ac85fd7dcdc23c79570d9b25fa7ee1',
  'allocation/frozen.json':'6fab3233507400ad46f9b89f47444d87755728617c500d898354f5e4adec9b4a',
  'allocation/order.json':'9791faeaa6185cbe24b2c59e6669e2a261bf57b8d65ca9bf6059706aa5b961e9',
  'allocation/observations.json':'8b3b56b751825827ea579bb83aaaebb038a761a59e5156a8e0a09581ab93159a'
}
function get(k){
  const p=join(base,k)
  assert.equal(fs.realpathSync(p),p,k)
  return file(p)
}
const proof='allocation/results.json'
const index='allocation/inventory.json'
function sources(){
  const entries=new Map()
  function add(k,h){
    const data=get(k)
    assert.equal(sha(data),h,k)
    entries.set(k,data)
  }
  for(const [k,h] of Object.entries(pinned))add(k,h)
  for(const [k,h] of Object.entries(JSON.parse(entries.get('allocation/frozen.json'))))
    add(k.startsWith('../')?k.slice(3):'allocation/'+k,h)
  const order=JSON.parse(entries.get('allocation/order.json'))
  const expected=order.flatMap(e=>['SKILL.md','note.md','answer.json'].map(f=>'work/'+e.id+'/'+f))
  for(const f of ['J1','J2','M1','M2'])expected.push('reviews/'+f+'.json')
  const records=JSON.parse(entries.get('allocation/observations.json'))
  assert.deepEqual(Object.keys(records),expected.sort())
  for(const [k,h] of Object.entries(records))add('allocation/'+k,h)
  const hashes=get(index)
  const table=JSON.parse(hashes)
  assert.deepEqual(Object.keys(table),['README.md','machine.mjs','run.mjs','scoring.mjs','test/machine.test.mjs','test/scoring.test.mjs'])
  for(const [k,h] of Object.entries(table))add('allocation/'+k,h)
  entries.set(index,hashes)
  const actual=[]
  function walk(path){
    for(const e of fs.readdirSync(join(base,path),{withFileTypes:true})){
      const k=path+'/'+e.name
      if(e.isDirectory())walk(k)
      else{
        assert.ok(e.isFile(),k)
        if(k!==proof)actual.push(k)
      }
    }
  }
  walk('allocation')
  assert.deepEqual(actual.sort(),[...entries.keys()].filter(k=>k.startsWith('allocation/')).sort())
  return entries
}
function run(){
  const [mode='check',dest,...extra]=process.argv.slice(2)
  assert.ok(['check','report','pack'].includes(mode)&&!extra.length&&Boolean(dest)===(mode==='pack'))
  const entries=sources()
  using area=fs.mkdtempDisposableSync(join(tmpdir(),'AI-SE 実演-'))
  const cwd=fs.realpathSync(area.path)
  for(const [key,data] of entries){
    const target=join(cwd,key)
    fs.mkdirSync(dirname(target),{recursive:true,mode:0o700})
    fs.writeFileSync(target,data,{flag:'wx',mode:0o600})
  }
  const exec=(...args)=>execFileSync(process.execPath,args,{cwd,encoding:'utf8',timeout:90000,
    env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:cwd,USERPROFILE:cwd,TMPDIR:cwd,TEMP:cwd,TMP:cwd}})
  const computation=JSON.parse(exec('allocation/scoring.mjs'))
  const passes=[]
  for(let i=0;i<3;i++){
    const log=exec('--test','--test-reporter=tap','allocation/test/machine.test.mjs','allocation/test/scoring.test.mjs')
    const names=log.split(/\r?\n/).filter(s=>/^ok \d+ - /.test(s))
    assert.ok(names.length&&!names.some(s=>/# (SKIP|TODO)/.test(s)))
    for(const key of ['tests','pass','fail','cancelled','skipped','todo']){
      const actual=Number(log.match(new RegExp('^# '+key+' (\\d+)','m'))?.[1])
      assert.equal(actual,['tests','pass'].includes(key)?names.length:0)
    }
    passes.push({count:names.length,sha256:sha(names.join('\n'))})
    assert.deepEqual(passes.at(-1),passes[0])
  }
  assert.deepEqual(entries,sources())
  const result=Buffer.from(JSON.stringify({...computation,inventory:sha(entries.get(index)),
    observations:pinned['allocation/observations.json'],passes},null,2)+'\n')
  if(mode==='report')return process.stdout.write(result)
  assert.ok(get(proof).equals(result),'集計結果の差異')
  if(mode==='check'){
    const {result,current,proposal}=computation.summary
    return console.log({result,current:current.answers,proposal:proposal.answers,passes})
  }
  entries.set(proof,result)
  const bytes=pack(new Map([...entries].sort(([a],[b])=>a<b?-1:1)))
  assert.deepEqual(decode(bytes),entries)
  fs.writeFileSync(dest,bytes,{flag:'wx',mode:0o600})
  console.log({sha256:sha(bytes),size:bytes.length,count:entries.size})
}
run()

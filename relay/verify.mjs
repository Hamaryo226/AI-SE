import assert from 'node:assert/strict'
import {writeFileSync,realpathSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {controlBytes,digest} from '../preview/src/policy.mjs'
import {parseTrialJson} from '../preview/src/trial-json.mjs'
import {pack,unpack} from '../preview/office/package.mjs'
import {report} from './study.mjs'

const base=realpathSync(join(import.meta.dirname,'..'))
const record='relay/evidence/local.json'
const bytes=key=>{
  assert.ok(key.split('/').every(x=>/^[a-zA-Z0-9_.-]+$/.test(x)&&!x.endsWith('.')))
  const path=join(base,key)
  assert.equal(realpathSync(path),path)
  const data=controlBytes(path)
  assert.ok(data?.length,key)
  return data
}
function source(){
  const proof='preview/evidence/local.json'
  const prior=bytes(proof)
  assert.equal(digest(prior),'181a965a3010366b07933835bd01ab921f5eb1c1208860dc6db44d69f05567d5')
  const entries=new Map([[proof,prior]])
  for(const [key,sha] of Object.entries(parseTrialJson(prior).sha256)){
    const path='preview/'+key,content=bytes(path)
    assert.equal(digest(content),sha,key)
    entries.set(path,content)
  }
  const names=parseTrialJson(bytes('relay/sources.json'))
  assert.ok(names.includes('sources.json')&&names.includes('verify.mjs')&&names.includes('README.md'))
  assert.equal(new Set(names.map(x=>x.toLowerCase())).size,names.length)
  assert.deepEqual(names.filter(k=>k.endsWith('.test.mjs')),readdirSync(join(base,'relay/test'))
    .filter(k=>k.endsWith('.test.mjs')).sort().map(k=>'test/'+k))
  for(const name of names){
    const key='relay/'+name
    assert.notEqual(key,record)
    entries.set(key,bytes(key))
  }
  return entries
}
function verify(){
  const src=source(),study=report()
  assert.deepEqual(study,parseTrialJson(src.get('relay/evidence/results.json')))
  const tests=[...src.keys()].filter(n=>n.startsWith('relay/test/')&&n.endsWith('.test.mjs'))
  const runs=[]
  for(let i=0;i<3;i++){
    const proc=spawnSync(process.execPath,['--test','--test-reporter=tap',...tests],
      {cwd:base,timeout:120000,encoding:'utf-8',maxBuffer:4*1024*1024})
    assert.equal(proc.status,0,proc.error?.message||proc.stderr||proc.stdout.slice(-4000))
    const names=proc.stdout.split(/\r?\n/).filter(s=>/^ok \d+ - /.test(s))
    assert.ok(names.length&&!names.some(s=>/# (SKIP|TODO)/.test(s)))
    assert.equal(Number(proc.stdout.match(/^# pass (\d+)$/m)?.[1]),names.length)
    runs.push({tests:names.length,fingerprint:digest(names.join('\n'))})
    assert.deepEqual(runs[0],runs.at(-1))
  }
  assert.deepEqual(src,source())
  return {review:'0.16.6',target:'0.16.5',runs,roles:study.roles,acceptance:'pending',
    sha256:Object.fromEntries([...src].map(([k,v])=>[k,digest(v)]))}
}
function archive(file){
  const src=source(),saved=bytes(record)
  const {sha256,review,runs}=parseTrialJson(saved)
  assert.equal(review,'0.16.6')
  assert.ok(runs.length===3&&runs.every(r=>r.tests>0&&r.tests===runs[0].tests&&r.fingerprint===runs[0].fingerprint))
  assert.deepEqual(sha256,Object.fromEntries([...src].map(([k,v])=>[k,digest(v)])))
  src.set(record,saved)
  const sorted=new Map([...src].sort(([a],[b])=>a<b?-1:1))
  const zip=pack(sorted)
  assert.deepEqual(unpack(zip),sorted)
  writeFileSync(file,zip,{flag:'wx',mode:0o600})
  return {entries:sorted.size,sha256:digest(zip)}
}
if(import.meta.main){
  const [action,file,...rest]=process.argv.slice(2)
  if(!rest.length&&action==='pack'&&file)console.log(JSON.stringify(archive(file)))
  else if(action==='report'&&!file)console.log(JSON.stringify(verify(),null,2))
  else if(action==='check'&&!file){
    const result=verify()
    assert.deepEqual(result,parseTrialJson(bytes(record)))
    console.log(JSON.stringify({runs:result.runs,roles:result.roles,acceptance:result.acceptance}))
  }else throw Error('node relay/verify.mjs check | report | pack NEW.zip')
}

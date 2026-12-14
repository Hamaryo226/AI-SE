import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pack,unpack} from '../office/package.mjs'
import {controlBytes,digest,parseJson} from '../src/policy.mjs'
import {replay} from './bridge.mjs'
import {audit} from './score.mjs'

const root=realpathSync(resolve(import.meta.dirname,'..'))
const proof='lookup/evidence/local.json'
const inventory='lookup/sources.json'
function load(key){
  assert.ok(['lab/.gitattributes','lab/.gitignore'].includes(key)||
    key.split('/').every(part=>/^[A-Za-z0-9_-][.A-Za-z0-9_-]*$/.test(part)&&!part.endsWith('.')),key)
  const path=join(root,key)
  assert.equal(realpathSync(path),path)
  const data=controlBytes(path)
  assert.ok(data?.length,key)
  return data
}
function source(){
  const baseline='lookup/baseline.json'
  const index=load(baseline)
  assert.equal(digest(index),'300824db0616c9bcd48c247bb3e6260555852a6b4c51f9d36e48c8902f233c23')
  const records=new Map()
  for(const {files} of Object.values(parseJson(index)))for(const [path,expected] of Object.entries(files)){
    const data=load(path)
    assert.equal(digest(data),expected,path)
    records.set(path,data)
  }
  assert.equal(records.size,72)
  const names=parseJson(load(inventory))
  assert.ok(names.includes(baseline)&&names.includes(inventory)&&names.includes('lookup/verify.mjs'))
  const tests=readdirSync(join(root,'lookup/test')).filter(n=>n.endsWith('.test.mjs')).sort()
  assert.deepEqual(names.filter(k=>k.endsWith('.test.mjs')),tests.map(n=>'lookup/test/'+n))
  assert.equal(new Set(names.map(k=>k.toLowerCase())).size,names.length)
  for(const name of names){
    assert.ok(name.startsWith('lookup/')&&name!==proof)
    records.set(name,load(name))
  }
  return new Map([...records].sort(([a],[b])=>a<b?-1:1))
}

function regression(files){
  const out=spawnSync(process.execPath,['--test','--test-reporter=tap',...files],{
    cwd:root,timeout:120000,encoding:'utf8',maxBuffer:4*1024*1024
  })
  assert.equal(out.status,0,out.error?.message||out.stderr||out.stdout?.slice(-2500))
  const passed=out.stdout.split(/\r?\n/).filter(x=>/^ok \d+ - /.test(x))
  assert.ok(passed.length&&!passed.some(x=>/# (SKIP|TODO)/.test(x)))
  assert.equal(Number(out.stdout.match(/^# pass (\d+)$/m)?.[1]),passed.length)
  assert.equal(Number(out.stdout.match(/^# tests (\d+)$/m)?.[1]),passed.length)
  return {count:passed.length,fingerprint:digest(passed.join('\n'))}
}
function verify(){
  const items=source()
  const comparisons=audit()
  assert.deepEqual(comparisons,parseJson(items.get('lookup/evidence/grades.json')))
  const results=replay()
  assert.deepEqual(results,parseJson(items.get('lookup/evidence/results.json')))
  const tests=[...items.keys()].filter(k=>k.endsWith('.test.mjs'))
  const runs=[]
  for(let i=0;i<3;i++){
    const round={reference:regression(tests.filter(k=>k.startsWith('test/'))),
      candidate:regression(tests.filter(k=>k.startsWith('lookup/')))}
    assert.equal(round.reference.count,37)
    assert.equal(round.candidate.count,46)
    runs.push(round)
    assert.deepEqual(round,runs[0])
  }
  assert.deepEqual(items,source())
  const report={review:'0.16.7',runs,fixtures:results.length,humanAcceptance:'pending',integration:'not-run',
    sha256:Object.fromEntries([...items].map(([k,v])=>[k,digest(v)]))}
  return {items,report}
}
if(import.meta.main){
  const [action,destination,...rest]=process.argv.slice(2)
  if(rest.length||!['check','report','pack'].includes(action)||Boolean(destination)!==(action==='pack'))
    throw Error('node lookup/verify.mjs check | report | pack NEW.zip')
  const {items,report}=verify()
  if(action==='report')console.log(JSON.stringify(report,null,2))
  else{
    const stored=load(proof)
    assert.deepEqual(parseJson(stored),report)
    if(action==='check'){
      const {sha256,...result}=report
      console.log(JSON.stringify(result))
    }else{
      items.set(proof,stored)
      const bytes=pack(items)
      assert.deepEqual(unpack(bytes),items)
      writeFileSync(destination,bytes,{mode:0o600,flag:'wx'})
      console.log(JSON.stringify({files:items.size,sha256:digest(bytes)}))
    }
  }
}

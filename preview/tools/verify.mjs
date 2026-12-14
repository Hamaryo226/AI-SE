// Offline repeatability check. Product discovery, Office rendering and live models are separate.
import {spawnSync} from 'node:child_process'
import {readdirSync,readFileSync,lstatSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {base,release} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {trace} from '../src/trace.mjs'
import assert from 'node:assert/strict'
const files=readdirSync(join(base,'test')).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>'test/'+f)
const trials=[]
for(let trial=1;trial<=3;trial++){
  const result=spawnSync(process.execPath,['--test','--test-reporter=tap',...files],
    {cwd:base,encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024})
  if(result.status!==0)throw Error((result.error?.message??'')+result.stderr+result.stdout.slice(-6000))
  const tests=result.stdout.split(/\r?\n/).filter(l=>/^ok \d+ - /.test(l))
  assert.ok(tests.length>0 && !tests.some(l=>/# (SKIP|TODO)/.test(l)))
  const match=result.stdout.match(/^# pass (\d+)$/m)
  assert.equal(tests.length,Number(match?.[1]))
  trials.push({trial,passed:tests.length,testsHash:digest(tests.join('\n'))})
}
assert.equal(new Set(trials.map(t=>t.testsHash)).size,1)
const audit=trace(base,read(join(base,'evidence/lab-trace.json')))
assert.equal(audit.open.length+audit.missing.length,0)
const sources={}
const include=read(join(base,'tools','sources.json'))
assert.ok(include.includes('tools/sources.json')&&include.includes('ai-se.mjs'))
assert.equal(new Set(include).size,include.length)
assert.deepEqual(include.filter(f=>f.endsWith('.test.mjs')).sort(),files)
for(const key of include){
  assert.match(key,/^(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9_.\/-]+$/)
  const path=join(base,key)
  assert.equal(realpathSync(path),path)
  assert.ok(lstatSync(path).isFile())
  sources[key]=digest(readFileSync(path))
}
console.log(JSON.stringify({release,environment:[process.platform,process.arch,process.version],
  scope:'ローカル回帰試験。実製品の発動と受入は含まない。',files,trials,
  labLinked:audit.linked,sha256:sources},null,2))

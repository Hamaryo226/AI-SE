// Offline repeatability check. Product discovery, Office rendering and live models are separate.
import {spawnSync} from 'node:child_process'
import {readdirSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {base,release} from '../src/distribution.mjs'
import {digest,read,controlBytes,parseJson} from '../src/policy.mjs'
import {trace} from '../src/trace.mjs'
import assert from 'node:assert/strict'

const inventory='tools/sources.json'
function snapshot(files){
  const include=parseJson(controlBytes(join(base,inventory)))
  assert.ok(include.includes(inventory)&&include.includes('ai-se.mjs')&&!include.includes('evidence/local.json'))
  assert.equal(new Set(include.map(k=>k.toLowerCase())).size,include.length)
  assert.deepEqual(include.filter(f=>f.endsWith('.test.mjs')).sort(),files)
  const sources={}
  for(const key of include){
    assert.match(key,/^(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9_.\/-]+$/)
    const path=join(base,key)
    assert.equal(realpathSync(path),path)
    const data=controlBytes(path)
    assert.ok(data?.length,key)
    sources[key]=digest(data)
  }
  return sources
}

export function verify(saved){
  const files=readdirSync(join(base,'test')).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>'test/'+f)
  const sources=snapshot(files)
  if(saved){
    assert.equal(saved.release,release)
    assert.deepEqual(saved.files,files)
    assert.deepEqual(saved.sha256,sources,'配布対象が試験時から変更されています')
  }
  const trials=[]
  for(let trial=1;trial<=3;trial++){
    const result=spawnSync(process.execPath,['--test','--test-reporter=tap',...files],
      {cwd:base,encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024})
    if(result.status!==0)throw Error((result.error?.message??'')+result.stderr+result.stdout.slice(-6000))
    const tests=result.stdout.split(/\r?\n/).filter(l=>/^ok \d+ - /.test(l))
    assert.ok(tests.length>0 && !tests.some(l=>/# (SKIP|TODO)/.test(l)))
    for(const field of ['tests','pass','fail','cancelled','skipped','todo']){
      const value=result.stdout.match(new RegExp('^# '+field+' ([0-9]+)$','m'))?.[1]
      assert.equal(Number(value),['tests','pass'].includes(field)?tests.length:0,field)
    }
    trials.push({trial,passed:tests.length,testsHash:digest(tests.join('\n'))})
    assert.equal(trials[0].testsHash,trials.at(-1).testsHash)
  }
  const audit=trace(base,read(join(base,'evidence/lab-trace.json')))
  assert.equal(audit.open.length+audit.missing.length,0)
  assert.equal(audit.linked,11)
  assert.deepEqual(snapshot(files),sources)
  const report={release,environment:[process.platform,process.arch,process.version],
    scope:'ローカル回帰試験。実製品の発動と受入は含まない。',files,trials,
    labLinked:audit.linked,sha256:sources}
  if(saved){
    assert.deepEqual({...saved,environment:report.environment},report)
    return {release,originalEnvironment:saved.environment,environment:report.environment,
      files:Object.keys(sources).length,trials,labLinked:audit.linked,humanAcceptance:'pending'}
  }
  return report
}
if(import.meta.main){
  const args=process.argv.slice(2)
  if(args.length&&!(args.length===1&&args[0]==='--check'))throw Error('node tools/verify.mjs [--check]')
  const saved=args.length?parseJson(controlBytes(join(base,'evidence/local.json'))):undefined
  if(args.length)assert.ok(saved)
  console.log(JSON.stringify(verify(saved),null,2))
}

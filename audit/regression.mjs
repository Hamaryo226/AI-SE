import assert from 'node:assert/strict'
import {mkdtempDisposableSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {compareTree,extract,file,openCandidate,sha,expected} from './package.mjs'

const reporter=join(import.meta.dirname,'reporter.mjs')
export function checkTests(rows,index){
  assert.equal(rows.length,410)
  assert.equal(new Set(rows.map(r=>r.name)).size,rows.length)
  assert.deepEqual([...new Set(rows.map(r=>r.file))].sort(),index.files)
  assert.ok(rows.every(r=>r.passed===true&&Number.isSafeInteger(r.line)&&r.line>0))
  const testsHash=sha(rows.map((r,i)=>'ok '+(i+1)+' - '+r.name).join('\n'))
  assert.deepEqual(index.trials,[1,2,3].map(trial=>({trial,passed:rows.length,testsHash})))
  return testsHash
}
export function portfolioDiff(actual,prior,index){
  const key='tools/portfolio.mjs'
  const current=actual.runtime[key],baseline=prior.runtime[key]
  assert.equal(baseline,'857d867df48b7f73bdfa2b59e270ede22564c70aef57c926ab9d60ffe8da0b9e')
  assert.equal(current,index.sha256[key])
  const normalized=structuredClone(actual)
  normalized.runtime[key]=baseline
  assert.deepEqual(normalized,prior)
  return {key,baseline,current,byteIdentical:false,measurementsMatch:true}
}

export const saved=Object.freeze({
  'lab-trace':'lab-trace','sprint-review':'continuity-v12/summary','governance':'runtime-v15/governance',
  'runtime-review':'runtime-v15/summary','delivery':'runtime-v15/delivery',
  'delivery-quality':'runtime-v15/delivery-quality','comparison-v11':'comparison-v11/results',
  'member-scale':'member-scale','proposals':'portfolio-v10/proposals','continuity':'runtime-v15/replay',
  'story-replay':'runtime-v15/story-replay','hook-assurance':'runtime-v15/hook-assurance'
})
// Only the preselected archive is executed, never arbitrary contents of a supplied directory.
export function repeat(path){
  const {entries,index}=openCandidate(path)
  const temp=mkdtempDisposableSync(join(tmpdir(),'受入 監査-'))
  try{
    const root=join(temp.path,'候補 0.15.0')
    extract(entries,root)
    const env={PATH:process.env.PATH,HOME:temp.path,USERPROFILE:temp.path,
      TMPDIR:temp.path,TMP:temp.path,TEMP:temp.path,SystemRoot:process.env.SystemRoot,LANG:'en_US.UTF-8'}
    const run=(...args)=>{
      const p=spawnSync(process.execPath,args,{cwd:root,env,timeout:180000,maxBuffer:16*1024*1024})
      if(p.status!==0)throw Error('再実行失敗 '+args[0]+' '+(p.error?.code??p.status))
      return p.stdout
    }
    const rounds=[]
    let cases
    for(let n=1;n<=3;n++){
      const raw=run('--test','--test-reporter='+reporter,...index.files)
      const rows=raw.toString().trimEnd().split(/\r?\n/).map(s=>JSON.parse(s))
      const testsHash=checkTests(rows,index)
      if(cases)assert.deepEqual(rows,cases)
      cases=rows
      rounds.push({n,passed:rows.length,testsHash})
    }
    const replayed={}
    for(const [tool,reference] of Object.entries(saved)){
      const out=run('tools/'+tool+'.mjs')
      const record='evidence/'+reference+'.json'
      assert.ok(out.equals(entries.get(record)),tool+' 保存結果不一致')
      replayed[tool]={record,sha256:sha(out)}
    }
    const portfolio=portfolioDiff(JSON.parse(run('tools/portfolio.mjs')),
      JSON.parse(entries.get('evidence/portfolio-v10/summary.json')),index)
    const sample=JSON.parse(run('lab/run.mjs'))
    const prior=JSON.parse(entries.get('lab/evidence.json'))
    assert.equal(sample.identicalNonTimingResults,3)
    assert.equal(sample.inputSha256,prior.inputSha256)
    assert.deepEqual(sample.steps,prior.steps)
    const regenerated=join(temp.path,'再作成.zip')
    run('tools/pack.mjs',regenerated)
    assert.equal(sha(file(regenerated)),expected)
    compareTree(entries,root)
    return {target:expected,environment:[process.platform,process.arch,process.version],
      files:index.files.length,rounds,cases,replayed,portfolio,
      lab:{trials:3,steps:sample.steps.length,checked:sha(JSON.stringify(sample.steps))},
      rebuilt:expected,unchanged:true}
  }finally{temp.remove()}
}
if(import.meta.main)console.log(JSON.stringify(repeat(process.argv[2]),null,2))

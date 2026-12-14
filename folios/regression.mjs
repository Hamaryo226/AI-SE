// This file only runs read-only checks on the two scratch trees staged by run.mjs.
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {file,sha} from '../audit/package.mjs'

export function regression(dir,home){
  function call(...args){
    const r=spawnSync(process.execPath,args,{cwd:dir,timeout:120000,encoding:'utf8',maxBuffer:8*1024*1024,
      env:{PATH:process.env.PATH,HOME:home,TEMP:home,TMPDIR:home,TMP:home,SystemRoot:process.env.SystemRoot}})
    if(r.status!==0)throw Error(r.error?.message||r.stderr.slice(0,1000)||r.stdout.match(/not ok [\s\S]{1,1300}/)?.[0]||r.stdout.slice(-850))
    return r.stdout
  }
  const suites=['skills','revision','reference-revision','evaluation','pairs','score-binding','trial-metrics']
  function test(...files){
    const tap=call('--test','--test-reporter=tap',...files)
    const rows=tap.split(/\r?\n/).filter(line=>/^ok \d+ - /.test(line))
    assert.ok(rows.length>0&&rows.every(v=>!/# (SKIP|TODO)/.test(v)))
    for(const k of ['tests','pass','fail','cancelled','skipped','todo']){
      const n=tap.match(new RegExp('^# '+k+' ([0-9]+)$','m'))?.[1]
      assert.equal(Number(n),['tests','pass'].includes(k)?rows.length:0)
    }
    return {count:rows.length,hash:sha(rows.join('\n'))}
  }
  function inspect(key){
    const checks=JSON.parse(call(key+'/tools/factory-checks.mjs'))
    assert.equal(checks.length,52)
    assert.ok(checks.every(r=>r.ok===true))
    const unit=test(...suites.map(s=>key+'/test/'+s+'.test.mjs'))
    return {helpers:checks.length,hash:sha(JSON.stringify(checks)),unit}
  }
  const guide='skills/ai-se-skill-factory/SKILL.md'
  assert.notEqual(sha(file(join(dir,'ridge',guide))),sha(file(join(dir,'trial',guide))))
  const trials=[]
  for(let i=0;i<3;i++){
    const base=inspect('ridge'),candidate=inspect('trial'),local=test('folios/check.test.mjs')
    assert.deepEqual(candidate,base)
    trials.push({base,candidate,local})
    assert.deepEqual(trials[0],trials.at(-1))
  }
  return {suites,trials}
}

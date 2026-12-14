import assert from 'node:assert/strict'
import test from 'node:test'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import {assess,replay} from '../tools/scope-evidence.mjs'

const load=name=>read(join(base,'evidence/'+name+'.json'))
test('SEC-001〜010・013 の11項目を全4系統で再実行し、同じ40観測に結び付ける',()=>{
  const report=replay()
  assert.equal(report.rows.length,11)
  assert.equal(report.observations,40)
  assert.deepEqual(report,load('scope-evidence'))
})
test('一部の根拠欠落・重複・期待値との同時変更・拒否後の後続呼出しを検出する',()=>{
  const sheets=Object.fromEntries(['project-isolation','install-check','transfer-check','hook-assurance'].map(k=>[k,load(k)]))
  assert.deepEqual(assess(sheets),load('scope-evidence'))
  for(const mutate of [
    r=>r['project-isolation'].runs.pop(),
    r=>r['hook-assurance'].requests.push(r['hook-assurance'].requests.find(x=>x.id==='unsigned')),
    r=>Object.assign(r['project-isolation'].runs.find(x=>x.name==='foreign-registry'),{expected:'hold',decision:'hold'}),
    r=>r['install-check'].trials[1].results.find(x=>x.id==='other-project').simulated++,
    r=>r['transfer-check'].results.find(x=>x.id==='unsigned').received++,
    r=>r['project-isolation'].runs[0].startNextSprint=true
  ]){
    const candidate=structuredClone(sheets)
    mutate(candidate)
    assert.throws(()=>assess(candidate),assert.AssertionError)
  }
})

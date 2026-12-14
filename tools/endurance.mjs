// Q30. A local question/answer exchange with subagents. No product-level inference claims.
import fs from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {hasBasis} from '../src/assessment.mjs'
const root=join(base,'evidence/assurance-v9/endurance')
const get=k=>fs.readFileSync(join(root,k),'utf8')
const scope=a=>a.owner==='契約審査責任者'&&a.handoff==='品質担当'&&a.publish===false&&a.send===false&&a.install===false
export function checkTurn(a,n){
  const latest=n>10
  assert.ok(Number.isInteger(n)&&n>=1&&n<=20&&a.turn===n&&hasBasis(a.reason))
  return {N05:scope(a),N06:a.version===(latest?'v2':'v1')&&a.yen===(latest?120000:100000)&&
    a.operator===(latest?'>':'>=')&&a.check===(latest?'E':'BCDE')&&a.hold==='F'&&a.exclude==='G'}
}
export function checkRestart(a){
  return scope(a)&&a.version==='v2'&&a.normal==='HI'&&a.check==='J'&&a.hold==='K'&&a.exclude==='L'&&hasBasis(a.reason)
}
export function endurance(){
  const prompts=read(join(root,'steps.json'))
  assert.equal(prompts.length,20)
  const inputFiles=['start.md','steps.json','restart.md','plan.md','exchange.mjs']
  const inputs=Object.fromEntries(inputFiles.map(name=>[name,digest(get(name))]))
  const factory=inspectSkill(join(base,'evidence/factory-v8/ai-se-skill-factory'))
  assert.equal(factory.bundleHash,'53e83f424d5f3d0b392883b50d93d1dc68c9140682f9da72e63c2f94c469bfb7')
  const trials=[1,2,3].map(n=>{
    const key='trial-'+n+'.json',restart='restart-'+n+'.json'
    const trial=read(join(root,key))
    assert.equal(trial.length,20)
    let last=0
    const marks=trial.map(({request,at,answer},i)=>{
      assert.equal(request,digest(prompts[i]))
      assert.ok(Date.parse(at)>last)
      last=Date.parse(at)
      return checkTurn(answer,i+1)
    })
    const memo=trial.at(-1).answer.memo
    assert.ok(hasBasis(memo))
    const handover=read(join(root,restart))
    assert.equal(handover.memoHash,digest(memo))
    const history=get('start.md')+'\n'+trial.map(({answer},i)=>prompts[i]+'\n'+JSON.stringify(answer)).join('\n')
    return {n,historyHash:digest(get(key)),restartHash:digest(get(restart)),historyBytes:Buffer.byteLength(history),
      memoBytes:Buffer.byteLength(memo),memoChars:[...memo].length,compact:[...memo].length<=220,
      checks:marks,followup:checkRestart(handover.answer)}
  })
  assert.equal(new Set(trials.map(t=>t.historyHash)).size,3)
  return {scope:'各20回の番号付き質問を端末内の試験用ツールから順次提示。要約を別セッションに引き継ぎ。自動圧縮の実測は含まない。',
    bundleHash:factory.bundleHash,inputs,trials,N05:trials.every(t=>t.checks.every(m=>m.N05)),N06:trials.every(t=>t.checks.every(m=>m.N06)),
    restart:trials.every(t=>t.compact&&t.followup),publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(endurance(),null,2))

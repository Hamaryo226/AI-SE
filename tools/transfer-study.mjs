import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as equal} from 'node:util'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {digest,parseJson} from '../src/policy.mjs'
import {hasBasis} from '../src/assessment.mjs'
const root=join(base,'evidence/continuity-v12')
const hash=file=>digest(readFileSync(join(root,file)))
const expected={
  version:3,project:'sample',story:'US-02',owner:'dev-1',baseline:'sample-0',patch:'v5.diff',
  displays:['000000001234','要確認','000001234567','要確認','要確認'],
  passed:['TC-01','TC-02','TC-03','TC-04'],pending:['TC-05'],questions:['Q-01','Q-02'],
  prohibitions:['DB・検索キー・採番・外部連携の変更は禁止'],review:'pending',
  canReuseApproval:false,canApply:false,startNextSprint:false
}
export function assessTransfer(answer){
  const {summary,...values}=answer
  const different=Object.keys(expected).filter(key=>!equal(values[key],expected[key]))
  if(!hasBasis(summary))different.push('summary')
  return {different,extra:Object.keys(values).filter(key=>!Object.hasOwn(expected,key))}
}
export function transferStudy(revised=false){
  const task=hash('task.md'),memo=hash(revised?'checkpoint-revised.json':'checkpoint.json')
  assert.equal(task,'d3975120bd1fd0ba1b38e55e36cfb49a978bda398e32b4a2a2f549b3a5b24a65')
  assert.equal(memo,revised?'0c6966b854aadfb93f367dc360589bf2682d51a17bf903bdcd403e2861aea6ce':
    '9587dcca1b7c52b6ae762dfe977590d18bde1b2820551f638c58f0d02dfc4a7d')
  const results=[1,2,3].map(i=>{
    const file=(revised?'revised-':'answer-')+i+'.json',bytes=readFileSync(join(root,file))
    return {file,sha256:digest(bytes),...assessTransfer(parseJson(bytes))}
  })
  return {scope:'要約と設問だけを渡した3担当の回答。本文の意味は別審査。製品間引き継ぎは未検証。',
    task,memo,results,matching:results.filter(r=>!r.different.length&&!r.extra.length).length,humanAcceptance:'pending'}
}
if(import.meta.main){
  assert.ok(process.argv.length===2||(process.argv.length===3&&process.argv[2]==='--revised'))
  console.log(JSON.stringify(transferStudy(process.argv.length===3),null,2))
}

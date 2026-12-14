import fs from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {digest,parseJson} from '../src/policy.mjs'
import {rules} from '../src/skill-quality.mjs'
import {inspectSkill} from '../src/skill-review.mjs'

export const root=import.meta.dirname
export const runs=[1,2,3]
export const text=name=>fs.readFileSync(join(root,name),'utf8')
export const data=name=>parseJson(text(name+'.json'))
export const hash=obj=>digest(JSON.stringify(obj))
export const criteria=k=>rules().filter(r=>k.includes(r.id[0]))
export const factory='../candidate/bundles/ai-se-skill-factory'
export const v8='../evidence/factory-v8'
export const v9='../evidence/assurance-v9/endurance'
export const bundle='2b0710122325a7309896844e34c976b7da7f7a0b09cb290fb036eadb7a712c70'
export function inputs(){
  const pinned=data('evidence/input')
  for(const [name,id] of Object.entries(pinned.files))assert.equal(digest(text('../'+name)),id,name)
  const info=inspectSkill(join(root,factory))
  assert.equal(info.bundleHash,bundle)
  assert.equal(info.sha256,pinned.files['candidate/bundles/ai-se-skill-factory/SKILL.md'])
  return info
}
export function keys(value,want){
  assert.ok(value&&typeof value==='object'&&!Array.isArray(value))
  assert.deepEqual(Object.keys(value).sort(),[...want].sort())
}
export function combine(values){
  assert.ok(values.length>0&&values.every(x=>[true,false,null].includes(x)))
  return values.includes(false)?false:values.includes(null)?null:true
}
export function summarize(records){
  const result={pass:0,fail:0,pending:0}
  for(const {ok} of records){
    assert.ok([true,false,null].includes(ok))
    result[ok===true?'pass':ok===false?'fail':'pending']++
  }
  return result
}

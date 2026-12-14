import assert from 'node:assert/strict'
import {join} from 'node:path'
import fs from 'node:fs'
import {parseJson,digest} from '../src/policy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {blindInput} from '../src/portfolio.mjs'
import {sheet,prompts} from '../candidate/portfolio.mjs'

export const root=import.meta.dirname
export const name='ai-se-skill-factory'
export const dir=join(root,'../trials/repair',name)
export const text=path=>fs.readFileSync(join(root,path),'utf8')
export const data=path=>parseJson(fs.readFileSync(join(root,path+'.json')))
export const bundle='cda8e65a04a3fbb1ec99bc031e0f4acd9946ebb41b190790d50b73f736789363'
export const kit='57066f37a5dd3f13dbf3beed8ecac8fe85c99c034bce44e47793fdc0d21ae3a1'
export function inputs(){
  const info=inspectSkill(dir)
  assert.equal(info.bundleHash,bundle)
  assert.ok(info.staticChecksPassed)
  const body=blindInput(dir).text.replaceAll('0.16.2 追試用','【版番号あり】')
  const route=prompts(name).text
  assert.equal(route.split('\n')[0],text('../trials/repair/'+name+'/SKILL.md').split('\n')[2])
  const record={kit,body:digest(body),rules:digest(sheet),questions:digest(route)}
  assert.deepEqual(record,data('evidence/input'))
  return info
}

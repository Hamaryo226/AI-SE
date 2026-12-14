import {join} from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {parseJson,digest} from '../summit/src/policy.mjs'
const base=import.meta.dirname
export const bytes=path=>fs.readFileSync(join(base,path))
export const data=key=>parseJson(bytes(key+'.json'))
export const study='../evidence/continuity-v12/roles/'
export const problems=data(study+'problems')
export const roles=Object.keys(problems)
export const batches=['A','B','C']
export const times=[1,2,3]
export const members=k=>{
  const i=batches.indexOf(k)
  assert.ok(i>=0)
  return roles.slice(i*8,i*8+8)
}
export function buildInputs(){
  assert.equal(roles.length,24)
  const freeze=data(study+'freeze')
  const current=data(study+'oracle')
  assert.deepEqual(current.analyst,[1,1])
  const inputs={}
  for(const k of ['brief.md','problems.json','oracle.json','criteria.md'])assert.equal(digest(bytes(study+k)),freeze[k])
  const packet=(k,prefix)=>bytes(study+'brief.md').toString()+members(k).map(id=>
    '\n## '+id+'\n\n'+bytes('../'+prefix+'roles/ai-se-'+id+'.md')+'\n設問　'+problems[id]+'\n').join('')
  for(const [index,k] of batches.entries()){
    const before=packet(k,''),after=packet(k,'summit/')
    assert.equal(digest(before),freeze['input'+index])
    assert.equal(before===after,k==='B')
    inputs[k+'.md']=after
  }
  inputs['oracle.json']=JSON.stringify({...current,analyst:[1]},null,2)+'\n'
  inputs['criteria.md']=bytes(study+'criteria.md').toString()
  return inputs
}
export function verify(){
  const inputs=buildInputs()
  for(const [file,body] of Object.entries(inputs))assert.equal(bytes('inputs/'+file).toString(),body,file)
  return {...inputs,'protocol.md':bytes('inputs/protocol.md').toString()}
}
if(import.meta.main)for(const [k,b] of Object.entries(buildInputs()))
  fs.writeFileSync(join(base,'inputs',k),b,{flag:'wx'})

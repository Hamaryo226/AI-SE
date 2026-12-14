// Run package checks, export a complete worksheet or validate recorded observations.
// This tool only reads the target and the supplied JSON; never loads a target module.
import {join,resolve} from 'node:path'
import {readdirSync} from 'node:fs'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {rules,packageChecks,summarizeQuality,withBusinessRules} from '../src/skill-quality.mjs'
import {hasBasis} from '../src/assessment.mjs'
import assert from 'node:assert/strict'

export function scan(){
  return readdirSync(join(base,'skills')).sort().map(name=>{
    const dir=join(base,'skills',name)
    return {name,bundleHash:inspectSkill(dir).bundleHash,rows:packageChecks(dir)}
  })
}
export function worksheet(path,business){
  const {name,bundleHash}=inspectSkill(path)
  const list=withBusinessRules(business)
  return {name,bundleHash,criteriaHash:digest(JSON.stringify(list)),observations:list.slice(8).map(({id})=>({id,ok:null,reason:'未検証'}))}
}
export function evaluate(path,record,business){
  const expected=worksheet(path,business)
  assert.equal(record.name,expected.name)
  assert.equal(record.bundleHash,expected.bundleHash)
  assert.equal(record.criteriaHash,expected.criteriaHash)
  for(const r of record.observations){
    assert.ok(r.ok===null||(hasBasis(r.reason)&&r.reason.trim()!=='未検証'))
  }
  return {name:expected.name,bundleHash:expected.bundleHash,criteriaHash:expected.criteriaHash,
    ...summarizeQuality([...packageChecks(path),...record.observations],business)}
}
if(import.meta.main){
  const [mode,folder,observations,profile,...extra]=process.argv.slice(2)
  let result
  if(mode==='scan'&&!folder)result=scan()
  else if(mode==='criteria'&&!folder)result=rules()
  else if(mode==='business'&&!folder)result=rules().filter(r=>'JKLM'.includes(r.id[0]))
  else if(mode==='template'&&folder&&!profile)result=worksheet(resolve(folder),observations?read(observations):undefined)
  else if(mode==='report'&&folder&&observations&&!extra.length){
    result=evaluate(resolve(folder),read(observations),profile?read(profile):undefined)
    if(result.total.pending||result.total.fail)process.exitCode=2
  }else throw Error('skill-quality.mjs scan | criteria | business | template DIR [RULES] | report DIR FILE [RULES]')
  console.log(JSON.stringify(result,null,2))
}

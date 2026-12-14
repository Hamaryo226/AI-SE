// Preserve which desk tasks had a single ballot and which had two.
import assert from 'node:assert/strict'
import {keyOf} from '../src/routing-study.mjs'
import {combine} from '../trials/common.mjs'
import {routingCases} from '../summit/src/routing-cases.mjs'
import {data,raw} from './review.mjs'
import {decode} from '../tools/desk-routing.mjs'

const batch='../evidence/assurance-v9/'
const packets=data(batch+'batch-key').sets
const cases=new Map(routingCases().map(c=>[c.id,c]))
const choice=value=>({selected:'Y',other:'N',clarify:'?'})[value]
const pair=new Set(['ai-se-skill-factory','ai-se-deliverables'])
export function traceDesk(name,old){
  const {serial,ids}=packets.find(s=>s.skill===name)
  const paired=pair.has(name)
  assert.equal(Array.isArray(old.observations),paired)
  let answers
  if(!paired){
    const desc=prefix=>raw('../'+prefix+'skills/'+name+'/SKILL.md').toString().split('\n')[2]
    assert.equal(desc(''),desc('summit/'))
    answers=decode(raw(batch+'desk/'+serial+'.txt').toString()).map(choice)
  }
  assert.equal(old.cases.length,10)
  const observations=old.cases.map((id,i)=>{
    const task=cases.get(id)
    assert.equal(task.skill,name)
    const expected=choice(keyOf(task))
    assert.ok(expected)
    const index=ids.indexOf(id)+1
    assert.ok(index>0)
    const record=paired?old.observations[i]:{index,expected,responses:answers[index-1],ok:answers[index-1]===expected}
    assert.equal(record.expected,expected)
    assert.equal(record.responses.length,paired?2:1)
    assert.match(record.responses,/^[YN?]+$/)
    assert.equal(record.ok,new Set(record.responses).size===1?record.responses[0]===expected:null)
    return record
  })
  assert.equal(combine(observations.map(o=>o.ok)),old.ok)
  return {observations,reviewers:paired?2:1,method:'机上判定の原票再照合（各問'+(paired?'2票':'1票')+'）'}
}

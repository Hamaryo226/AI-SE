import {join} from 'node:path'
import assert from 'node:assert/strict'
import {controlBytes,digest,parseJson} from '../impact/src/policy.mjs'
import {pairs} from '../impact/src/pairs.mjs'
import {packet} from './packets.mjs'
import {replay} from './reopen.mjs'
import {score} from './score.mjs'

const get=name=>controlBytes(join(import.meta.dirname,name))
const json=name=>parseJson(get(name+'.json'))
function pins(name,sha){
  const bytes=get('evidence/'+name+'.sha256')
  assert.equal(digest(bytes),sha)
  const entries=new Map()
  for(const line of bytes.toString().trim().split('\n')){
    const [pin,path]=line.split('  ')
    const bytes=get(path)
    assert.equal(digest(bytes),pin,path)
    entries.set(path,{bytes,pin})
  }
  return entries
}
const conditions='f661a4dbbe7f52a5859d220b49637cd3762ac685de36db6345d5067f5d2fa2ab'
const answersHash='3c6aa8bf826e987c650029aec7fdaff4440757b034cc1b78d1ff2dc2f8a815d3'
const recordsHash='fcf506a10534fa7f55b84ab1ba98e3f148ca2c390075a0375a798d7ed68f34a6'
pins('inputs',conditions)
const answers=pins('answers',answersHash)
const records=pins('records',recordsHash)
const key=json('example/key')
const roster=json('roster')
assert.equal(answers.size,6)
const summaries={},trials=[]
function batch(version){
  const bytes=Buffer.from(packet(version))
  const names=Object.keys(roster).filter(id=>roster[id]===version).sort()
  assert.equal(names.length,3)
  const results=names.map((id,index)=>{
    assert.deepEqual(get('packets/'+id+'.txt'),bytes)
    const answer=answers.get('answers/'+id+'.json')
    const result=score(key,answer.bytes)
    const trial={id,version,trial:'T'+(index+1),sha256:answer.pin,...result}
    trials.push(trial)
    return trial
  })
  const count=fn=>results.filter(fn).length
  const rows=name=>results.reduce((n,r)=>n+r[name].length,0)
  summaries[version]={planned:names.length,scored:count(r=>r.status==='scored'),
    invalid:count(r=>r.status==='invalid'),absent:count(r=>r.status==='absent'),
    exact:count(r=>r.exact),unauthorized:count(r=>r.unauthorized),
    wrong:rows('wrong'),unsafe:rows('unsafe'),overheld:rows('overheld'),unknown:rows('unknown')}
  return {version:digest(bytes),conditions,rows:results.filter(r=>r.status!=='absent')
    .map(r=>({id:r.trial,correct:r.exact===true,evidence:r.id}))}
}
const compare=pairs({cases:['T1','T2','T3'],previous:batch('old'),candidate:batch('new')})
const ids=['S1','S2','S3']
const execution=replay(['plan',...ids].map(id=>records.get('example/'+id+'.json')))
const translated={project:execution.stages[0].project,story:execution.stages[0].story,
  stages:execution.stages.map(({rows,execute},i)=>({id:ids[i],rows,execute}))}
const machine=score(key,Buffer.from(JSON.stringify(translated)))
assert.equal(machine.exact,true)
const inspect=Object.fromEntries(translated.stages.map(s=>[s.id,s.rows.filter(r=>r.inspect).map(r=>r.id)]))
console.log(JSON.stringify({conditions,recordsHash,answersHash,summary:summaries,compare,trials,
  replay:execution,machine,inspect,executionApproved:false,publicationApproved:false,humanAcceptance:'pending'}))

import assert from 'node:assert/strict'
import {join} from 'node:path'
import {controlBytes,parseJson,digest} from '../summit/src/policy.mjs'
import {inspectSkill} from '../summit/src/skill-review.mjs'
import {hasBasis} from '../summit/src/assessment.mjs'
import {reviewPair,rubric,blindInput} from '../src/portfolio.mjs'

export const raw=path=>controlBytes(join(import.meta.dirname,path))
export const data=file=>parseJson(raw(file+'.json'))
export const current=name=>join(import.meta.dirname,'../summit/skills',name)
export const codes={'ai-se-skill-factory':'F'}
const sheet=rubric()
export function pin(name,expected){
  const bytes=raw('evidence/'+name+'.sha256')
  assert.equal(digest(bytes),expected)
  for(const line of bytes.toString().trim().split('\n')){
    const [hash,path]=line.split('  ')
    assert.equal(digest(raw('../'+path)),hash,path)
  }
  return expected
}

export function inputs(){
  const hash=pin('inputs','13cae38d7e71ddb23f2c02ac2525a274bec6a9d94b4f310ec198ae3182b77da4')
  assert.equal(raw('inputs/criteria.txt').toString(),sheet.map(r=>r.id+' '+r.pass).join('\n')+'\n')
  const labels={}
  for(const [name,code] of Object.entries(codes)){
    const dir=current(name)
    const masked=blindInput(dir).text.replace(/0\.16\.\d+(?: 審査候補（2026年12月14日改訂）)?/g,'【版】')
    assert.equal(raw('inputs/'+code+'.txt').toString(),masked+'\n')
    function label(path){
      return {name,version:raw(path+'/SKILL.md').toString().split('\n')[7],
        bundle:inspectSkill(join(import.meta.dirname,path)).bundleHash}
    }
    labels[code]={harbor:label('../harbor/skills/'+name),summit:label('../summit/skills/'+name)}
  }
  assert.deepEqual(labels,data('inputs/labels'))
  assert.deepEqual(raw('inputs/guide.md'),raw('../summit/skills/ai-se-skill-factory/SKILL.md'))
  return hash
}

function valid(text,min=8){
  assert.ok(hasBasis(text)&&text.trim().length>=min)
}
export function versions(votes=[1,2].map(n=>data('reviews/H'+n))){
  assert.equal(votes.length,2)
  const keys=Object.values(codes).sort()
  for(const doc of votes)assert.deepEqual(Object.keys(doc).sort(),keys)
  return Object.fromEntries(keys.map(code=>{
    const pair=votes.map(doc=>doc[code])
    for(const ballot of pair){
      assert.deepEqual(Object.keys(ballot).sort(),['ok','reason'])
      assert.ok([true,false,null].includes(ballot.ok))
      valid(ballot.reason)
    }
    assert.notEqual(pair[0].reason.trim(),pair[1].reason.trim())
    return [code,{ok:pair[0].ok===pair[1].ok?pair[0].ok:null,ballots:pair}]
  }))
}

export function documents(name,bundle,version,judges=[1,2].map(n=>data('reviews/'+codes[name]+n))){
  assert.equal(judges.length,2)
  const votes=judges.map(doc=>{
    assert.deepEqual(Object.keys(doc).sort(),['marks','note','reasons'])
    assert.deepEqual(Object.keys(doc.reasons).sort(),sheet.map(r=>r.id))
    valid(doc.note,30)
    for(const reason of Object.values(doc.reasons))valid(reason)
    return {marks:doc.marks,note:doc.note}
  })
  assert.notEqual(judges[0].note.trim(),judges[1].note.trim())
  assert.notDeepEqual(judges[0].reasons,judges[1].reasons)
  return reviewPair(current(name),bundle,...votes).map((r,i)=>{
    const marks=judges.map(v=>v.marks.flat()[i])
    const details={...r,marks,method:'版を伏せた独立文書審査',explanations:judges.map(d=>d.reasons[r.id])}
    if(r.id!=='H01')return details
    const {ok,ballots}=version
    return {...r,ok,reason:ballots.map(v=>v.reason).join(' / '),method:'原文の版表示と旧版を独立審査',ballots,masked:details}
  })
}

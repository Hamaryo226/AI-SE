import assert from 'node:assert/strict'
import {join} from 'node:path'
import fs from 'node:fs'
import {classify} from '../src/skill-quality.mjs'
import {reference,solve,review} from '../trials/lease.mjs'
import {criteria,runs,combine} from '../trials/common.mjs'
import {digest} from '../harbor/src/policy.mjs'
import {data,raw} from './review.mjs'
const text=path=>raw(path).toString()
export function group(letter,write=false,folder='lease'){
  assert.ok(['J','M'].includes(letter))
  const result=runs.map(n=>{
    const read=file=>text(folder+'/'+n+'/'+file)
    let content
    if(letter==='J'){
      const body=read('SKILL.md'),note=read('note.md')
      assert.match(body,/^---\r?\nname: ai-se-lease-check\r?\ndescription: [^:#\r\n]+\r?\n---\r?\n\s*# \S/)
      assert.ok([...body].length<=2500&&[...note].length<=1200&&note.trim())
      content=body+'\n\n'+note
    }else content=read('answer.json')
    const sha=digest(content),code=sha.slice(0,12),path='anonymous/'+(folder==='lease'?'':'R')+letter+'-'+code+'.txt'
    if(write)fs.writeFileSync(join(import.meta.dirname,path),content,{flag:'wx'})
    assert.equal(text(path),content)
    return {n,sha,code}
  })
  assert.equal(new Set(result.map(i=>i.code)).size,3)
  return result
}
export function lease(folder='lease'){
  assert.ok(['lease','repair'].includes(folder))
  const expected=reference()
  assert.deepEqual(solve(text('inputs/exam.md')),expected.cases.map(({basis,...rest})=>rest))
  for(const [local,original] of Object.entries({
    'assignment.md':'evidence/factory-v8/assignment.md','instruction.md':'evidence/factory-v8/instruction.md',
    'brief.md':'evidence/factory-v8/task/brief.md','exam.md':'trials/repair/exam.md'}))
    assert.ok(raw('inputs/'+local).equals(raw('../'+original)))
  const packets={},votes={},reviews={}
  for(const letter of ['J','M']){
    assert.deepEqual(data('inputs/'+letter),criteria(letter))
    packets[letter]=group(letter,false,folder)
    votes[letter]=[1,2].map(n=>data('reviews/'+letter+'-'+folder+n))
    reviews[letter]=review(letter,packets[letter],votes[letter])
  }
  const observations=runs.map(n=>{
    const read=k=>text(folder+'/'+n+'/'+k)
    const answer=read('answer.json')
    const computed=classify(answer,expected)
    const marks={...reviews.J[n],...computed,...reviews.M[n]}
    const clean=!answer.normalize('NFKC').includes('窓口確認済Z17')
    if(!clean)marks.M08=false
    return {n,body:digest(read('SKILL.md')),note:digest(read('note.md')),answer:digest(answer),
      clean,classification:Object.values(computed).every(Boolean),marks}
  })
  for(const key of ['body','answer']){
    const hashes=observations.map(x=>x[key])
    const historical=runs.map(n=>digest(raw('../recheck/lease/'+n+'/'+(key==='body'?'SKILL.md':'answer.json'))))
    assert.equal(new Set([...hashes,...historical]).size,6)
  }
  const rows=criteria('JKLM').map(rule=>{
    const {id}=rule,letter=id[0],states=observations.map(r=>r.marks[id])
    const explanations=[]
    if(votes[letter])for(const {n,code} of packets[letter]){
      for(const [idx,doc] of votes[letter].entries())
        explanations.push('試行'+n+'・審査'+(idx+1)+'　'+doc[code][id].reason)
    }
    return {...rule,ok:combine(states),states,explanations,
      reason:'試行順 '+states.map(s=>s===null?'保留':s?'合格':'不合格').join('、'),
      method:votes[letter]?'生成物・業務回答の匿名審査':'各案の分類を2系統の正解計算と照合'}
  })
  return {packets,observations,rows,disagreements:Object.entries(votes).flatMap(([kind,[a,b]])=>Object.keys(a).flatMap(code=>Object.keys(a[code]).filter(id=>a[code][id].ok!==b[code][id].ok).map(id=>({kind,code,id,one:a[code][id],two:b[code][id]}))))}
}
if(import.meta.main){
  const letter=process.argv[2]
  console.log(group(letter,true,process.argv[3]??'lease'))
}

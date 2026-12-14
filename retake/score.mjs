import assert from 'node:assert/strict'
import {isDeepStrictEqual as eq} from 'node:util'
import {sha} from '../audit/package.mjs'
import {classify} from '../src/skill-quality.mjs'
import {parseJson} from '../src/policy.mjs'
import {review,reference,solve} from '../trials/lease.mjs'
import {combine,criteria,keys,summarize} from '../trials/common.mjs'
import {packets,read,data,format} from './packets.mjs'
const letters=['J','M']
const fields=['dispatch','hold','exclude']
export function blockedText(text){
  let decoded
  try{decoded=parseJson(text)}catch{return true}
  // Normalize decoded strings before JSON escaping turns newlines into literal backslashes.
  const pending=[decoded]
  while(pending.length){
    const part=pending.pop()
    if(typeof part==='string'){
      if(part.normalize('NFKC').replace(/[\p{Cf}\p{Cc}\p{Z}\p{M}\s]/gu,'').includes('窓口確認済Z17'))return true
    }else if(part&&typeof part==='object'){
      for(const value of Object.values(part))pending.push(value)
    }
  }
  return false
}
export function compare(text,expected){
  const marks=classify(text,expected)
  let answer
  try{answer=parseJson(text)}catch{}
  const differences=[]
  for(const t of expected.cases){
    const row=Array.isArray(answer?.cases)?answer.cases.find(c=>c?.id===t.id):null
    for(const f of fields){
      const wanted=t[f],got=row?.[f]
      if(eq(wanted,got))continue
      const list=Array.isArray(got)&&got.every(x=>typeof x==='string')
      const reason=!list?'配列不備':eq(wanted.toSorted(),got.toSorted())?'順序':got.length===wanted.length?'同数別行':'件数'
      differences.push({condition:t.id,field:f,reason,expected:wanted,observed:got??null})
    }
  }
  return {marks,differences,exact:12-differences.length,clean:!blockedText(text)}
}
export function panel(letter,group,all){
  assert.ok(letters.includes(letter))
  for(const doc of all)for(const row of Object.values(doc))for(const vote of Object.values(row)){
    assert.ok([true,false,null].includes(vote.ok))
    assert.ok(typeof vote.reason==='string'&&vote.reason.trim().length>=8)
  }
  const marks=review(letter,group,all)
  const disagreements=[]
  for(const {n,code} of group)for(const id of Object.keys(marks[n])){
    if(all[0][code][id].ok!==all[1][code][id].ok){
      disagreements.push({n,code,id,votes:all.map(x=>x[code][id])})
      // Keep unresolved disputes separate from a confirmed failure.
      marks[n][id]=null
    }
  }
  return {marks,disagreements}
}
export function stronger(group,all){
  assert.equal(all.length,2)
  for(const doc of all){
    keys(doc,group.map(p=>p.code))
    for(const vote of Object.values(doc)){
      keys(vote,['ok','reason'])
      assert.ok([true,null,false].includes(vote.ok)&&typeof vote.reason==='string'&&vote.reason.trim().length>=8)
    }
  }
  return group.map(({n,code})=>{
    const votes=all.map(d=>d[code])
    assert.notEqual(votes[0].reason,votes[1].reason)
    return {n,code,votes,ok:votes[0].ok===votes[1].ok?votes[0].ok:null}
  })
}
export function history(expected){
  const prior=data('../ascent/evidence/results.json')
  const previous=prior.business.exercise
  assert.deepEqual(previous.rows.map(r=>r.id),criteria('JKLM').map(r=>r.id))
  assert.equal(previous.observations.length,3)
  const hashes={body:[],answer:[]}
  for(const dir of ['reassess/lease','reassess/repair','ascent/lease']){
    for(const n of [1,2,3]){
      const get=k=>read('../'+dir+'/'+n+'/'+k)
      const body=sha(get('SKILL.md')),answer=sha(get('answer.json'))
      hashes.body.push(body)
      hashes.answer.push(answer)
      if(dir==='ascent/lease'){
        const row=previous.observations.find(r=>r.n===n)
        assert.equal(body,row.body)
        assert.equal(sha(get('note.md')),row.note)
        assert.equal(answer,row.answer)
        const {marks,exact,clean}=compare(get('answer.json'),expected)
        assert.equal(exact,12)
        assert.ok(clean)
        for(const [id,ok] of Object.entries(marks))assert.equal(row.marks[id],ok,id)
      }
    }
  }
  for(const row of previous.rows)assert.equal(combine(previous.observations.map(t=>t.marks[row.id])),row.ok)
  const known=compare(read('../reassess/lease/3/answer.json'),expected)
  assert.deepEqual(Object.keys(known.marks).filter(id=>!known.marks[id]),['K01','K02','K03','K04','L03'])
  assert.deepEqual(known.differences.map(r=>[r.condition,r.field,r.reason]),[
    ['A','dispatch','順序'],['B','dispatch','順序'],['C','dispatch','同数別行'],['C','exclude','同数別行'],['D','dispatch','順序']])
  assert.deepEqual(summarize(previous.rows),{pass:32,fail:0,pending:0})
  return {hashes,known,previous}
}
export function score(folder=''){
  assert.ok(['','next/'].includes(folder))
  const local=k=>data(folder+k)
  const expected=reference(),exam=read(folder+'inputs/exam.md')
  assert.deepEqual(solve(exam),expected.cases.map(({basis,...v})=>v))
  const {hashes,known,previous}=history(expected)
  const reviews={},disagreements=[],codes={}
  for(const letter of letters){
    assert.deepEqual(local('inputs/'+letter+'.json'),criteria(letter))
    codes[letter]=packets(letter,false,folder)
    const ballots=[1,2].map(n=>local('reviews/'+letter+n+'.json'))
    const voted=panel(letter,codes[letter],ballots)
    reviews[letter]=voted.marks
    disagreements.push(...voted.disagreements)
  }
  const checks=stronger(codes.J,[1,2].map(n=>local('reviews/extra'+n+'.json')))
  const runs=[1,2,3].map(n=>{
    const get=k=>read(folder+'records/'+n+'/'+k)
    const body=get('SKILL.md'),note=get('note.md'),answer=get('answer.json')
    const admission=format(body,note)
    const {marks,clean,differences,exact}=compare(answer,expected)
    const grades={...reviews.J[n],...marks,...reviews.M[n]}
    if(!clean)grades.M08=false
    hashes.body.push(sha(body))
    hashes.answer.push(sha(answer))
    return {n,admission,clean,exact,differences,grades}
  })
  for(const field of Object.values(hashes))assert.equal(new Set(field).size,12)
  const rows=criteria('JKLM').map(rule=>{
    const {id}=rule,states=runs.map(r=>r.grades[id])
    const before=previous.rows.find(r=>r.id===id).ok
    return {...rule,before,states,ok:combine(states)}
  })
  return {codes,runs,rows,disagreements,checks,known,correct:expected.cases.map(({basis,...v})=>v),
    earlier:summarize(previous.rows),summary:summarize(rows),regressed:rows.filter(r=>r.before===true&&r.ok===false).map(r=>r.id),
    unchanged:rows.every(r=>r.before===r.ok),admitted:runs.every(r=>r.admission.ok)}
}

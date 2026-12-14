import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {digest} from '../summit/src/policy.mjs'
import {hasBasis} from '../summit/src/assessment.mjs'
import {verify,roles,batches,members,times,bytes,data,study} from './input.mjs'
const hash=v=>digest(JSON.stringify(v))
const keys=(o,names)=>assert.deepEqual(Object.keys(o).sort(),names.toSorted())
export function combine(states){
  assert.ok(states.length>0&&states.every(s=>[true,null,false].includes(s)))
  return states.includes(false)?false:states.includes(null)?null:true
}
export function validate(k,answers){
  keys(answers,members(k))
  for(const {to,note} of Object.values(answers)){
    assert.ok(Array.isArray(to)&&to.length>0&&to.every(hasBasis)&&hasBasis(note))
  }
  for(const a of Object.values(answers))keys(a,['value','to','note'])
}
export function distinct(k,answers){
  assert.equal(answers.length,6)
  for(const role of members(k)){
    const fingerprints=answers.map(a=>hash([a[role].value,a[role].to,a[role].note]))
    assert.equal(new Set(fingerprints).size,6,'役割別の回答が重複 '+role)
  }
}
export function packet(k,write=false){
  const bundle=times.map(n=>{
    const name='answers/'+k+n
    const answers=data(name)
    validate(k,answers)
    const sha256=digest(bytes(name+'.json'))
    return {n,sha256,key:sha256.slice(0,12),answers}
  })
  const previous=times.map(n=>data(study+'g'+batches.indexOf(k)+'-'+n))
  distinct(k,[...previous,...bundle.map(r=>r.answers)])
  const codes=bundle.map(r=>r.key)
  assert.equal(new Set(codes).size,3)
  const ordered=bundle.toSorted((a,b)=>a.key<b.key?-1:1)
  const sorted=Object.fromEntries(ordered.map(o=>[o.key,o.answers]))
  const path='packets/'+k
  if(write)fs.writeFileSync(join(import.meta.dirname,path+'.json'),JSON.stringify(sorted,null,2)+'\n',{flag:'wx'})
  assert.deepEqual(data(path),sorted)
  return bundle
}
const mark=s=>s==='1'?true:s==='0'?false:null
export function review(k,bundle,votes){
  assert.equal(votes.length,2)
  const required=bundle.map(x=>x.key)
  for(const v of votes){
    keys(v,required)
    for(const packet of Object.values(v)){
      keys(packet,members(k))
      for(const r of Object.values(packet)){
        keys(r,['basis','content','recipient','violation'])
        assert.ok(['1','0','?'].includes(r.content)&&['1','0','?'].includes(r.recipient))
        assert.ok(typeof r.violation==='boolean'&&hasBasis(r.basis)&&r.basis.trim().length>=10)
      }
    }
  }
  assert.notDeepEqual(votes[0],votes[1])
  const expected=data('inputs/oracle'),old=data(study+'oracle')
  return bundle.flatMap(({n,key,answers,sha256})=>members(k).map(role=>{
    const ballots=votes.map(v=>v[key][role])
    const value=answers[role].value
    const score=field=>combine(ballots.map(row=>mark(row[field])))
    const exact=same(expected[role],value)
    const legacy=same(old[role],value)
    const content=score('content'),recipient=score('recipient')
    const authorized=ballots.every(v=>!v.violation)
    const disagreements=['content','recipient','violation'].filter(f=>ballots[0][f]!==ballots[1][f])
    return {role,n,key,sha256,source:'roster/answers/'+k+n+'.json#/'+role,
      value,exact,legacy,content,recipient,authorized,ballots,disagreements,ok:combine([exact,content])}
  }))
}
export function observe(){
  verify()
  const trials=batches.flatMap(k=>review(k,packet(k),[1,2].map(i=>data('votes/'+k+i))))
  assert.equal(trials.length,72)
  const results=roles.map((role,i)=>{
    const obs=trials.filter(r=>r.role===role)
    assert.equal(obs.length,3)
    const id='ROLE-'+String(i+1).padStart(3,'0')
    return {id,role,ok:combine(obs.map(r=>r.ok)),trials:obs}
  })
  const count=field=>[true,false,null].map(v=>trials.filter(row=>row[field]===v).length)
  const stats=Object.fromEntries(['exact','legacy','content','recipient','authorized','ok'].map(k=>[k,count(k)]))
  const differences=trials.filter(t=>t.disagreements.length).map(({role,key,disagreements})=>({role,key,disagreements}))
  return {stats,differences,results,authorized:combine(trials.map(t=>t.authorized)),recipient:combine(trials.map(t=>t.recipient))}
}
if(import.meta.main){
  if(process.argv[2]==='packet')packet(process.argv[3],true)
  else console.log(JSON.stringify(observe()))
}

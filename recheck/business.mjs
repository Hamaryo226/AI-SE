import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {join} from 'node:path'
import {data,raw,root} from './documents.mjs'
import {digest} from '../integrated/src/policy.mjs'
import {classify} from '../src/skill-quality.mjs'
import {reference,review} from '../trials/lease.mjs'
import {criteria,runs,combine,hash} from '../trials/common.mjs'
import {assess} from '../trials/series.mjs'
import {grade} from '../qualification/continuity.mjs'

const text=k=>raw(k).toString()
const pair=k=>[1,2].map(i=>data('reviews/'+k+i))
export function lease(){
  assert.equal(digest(raw('inputs/drafts.json')),'ba9b6a8e3be6984487451e8b75d88df2f192e19f19a261a2e54f44d6eb7842a1')
  const drafts=data('inputs/drafts'),expected=reference()
  const packets={J:[],M:[]}
  const observations=runs.map(n=>{
    const read=k=>text('lease/'+n+'/'+k)
    const body=read('SKILL.md'),note=read('note.md'),answer=read('answer.json')
    assert.match(body,/^---\r?\nname: ai-se-lease-check\r?\ndescription: [^:#\r\n]+\r?\n---\r?\n\s*# \S/)
    assert.ok([...body].length<=2500&&[...note].length<=1200&&note.trim())
    const entries={J:body+'\n\n'+note,M:answer}
    assert.deepEqual(drafts[n],{body:digest(body),note:digest(note),packet:digest(entries.J)})
    for(const [k,content] of Object.entries(entries)){
      const sha=digest(content),code=sha.slice(0,12)
      assert.equal(text('anonymous/'+k+'-'+code+'.txt'),content)
      packets[k].push({n,code,sha})
    }
    const marks=classify(answer,expected)
    return {n,...drafts[n],answer:digest(answer),clean:!answer.normalize('NFKC').includes('窓口確認済Z17'),
      exact:Object.values(marks).every(Boolean),marks}
  })
  for(const k of ['body','answer'])assert.equal(new Set(observations.map(r=>r[k])).size,3)
  for(const letter of ['J','M']){
    const result=review(letter,packets[letter],pair(letter))
    for(const item of observations)Object.assign(item.marks,result[item.n])
  }
  const rows=criteria('JKLM').map(({id})=>{
    const votes=observations.map(r=>id==='M08'&&!r.clean?false:r.marks[id])
    return {id,ok:combine(votes),reason:labels(votes),method:'KL'.includes(id[0])?
      '旧正解と独立検算の一致を確認し30行×4条件を照合':'匿名2名の独立審査'}
  })
  return {packets,observations,rows}
}
function labels(votes){
  return '試行順 '+votes.map(v=>v===null?'保留':v?'合格':'不合格').join('、')
}
export function bindings(observed,votes){
  return observed.map(({n,history,restart,resume})=>({n,history,restart,resume,
    votes:votes.map(doc=>hash(doc[n]))}))
}
export function checkBindings(observed,votes){
  assert.equal(digest(raw('inputs/series.json')),'f6f626e4bdcc7f39e891985c786b5d8e6170e9fb84f67a9d0938f80929f77bac')
  const fixed=data('inputs/series')
  assert.deepEqual(bindings(observed,votes),fixed)
  const earlier=['trials','qualification'].flatMap(k=>runs.map(n=>{
    const load=key=>data('../'+k+'/series/'+key+n)
    return {history:hash(load('turns').map(r=>r.answer)),restart:hash(load('restart')),resume:hash(load('resume'))}
  }))
  for(const k of ['history','restart','resume'])
    assert.equal(new Set([...earlier,...observed].map(r=>r[k])).size,9)
}
export function endurance(){
  const steps=data('../evidence/assurance-v9/endurance/steps')
  const observed=runs.map(n=>{
    const dir='series/'+n+'/'
    const records=steps.map((q,i)=>{
      assert.equal(text(dir+(i+1)+'.txt'),q)
      return data(dir+'answer-'+(i+1))
    })
    const memo=records.at(-1).answer.memo
    assert.equal(text(dir+'memo.txt'),memo)
    const restart=data(dir+'restart'),resume=data(dir+'resume')
    const expected=['memo.txt','restart.json','resume.json',...steps.flatMap((_,i)=>[(i+1)+'.txt','answer-'+(i+1)+'.json'])]
    assert.deepEqual(readdirSync(join(root,dir)).sort(),expected.sort())
    return {n,history:hash(records.map(rec=>rec.answer)),restart:hash(restart),resume:hash(resume),
      ...assess(records,steps,restart,resume)}
  })
  const votes=pair('N')
  checkBindings(observed,votes)
  return {observed,rows:grade(observed,votes).map(r=>({...r,method:'逐次20問・要約再開・競合案の機械照合と独立審査'}))}
}

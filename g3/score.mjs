import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {isDeepStrictEqual as equal} from 'node:util'
import {createHash} from 'node:crypto'
import {parseTrialJson as parse} from '../ridge/src/trial-json.mjs'
import {inspectSkill} from '../ridge/src/skill-review.mjs'
import {grade} from '../dials/oracle.mjs'
import {compareExtra} from '../dials/judge.mjs'
import {changes} from '../folios/check.mjs'
import {keys} from './keys.mjs'

export const read=file=>readFileSync(new URL(file,import.meta.url))
export const hash=file=>createHash('sha256').update(read(file)).digest('hex')
export const ids=['D1','D2','D3','F1','F2','F3']
export function inspect(id){
  const dir='records/'+id+'/'
  const name=id.startsWith('D')?'ai-se-meter-review':'ai-se-folio-check'
  const skill=inspectSkill(fileURLToPath(new URL(dir+name,import.meta.url)))
  assert.equal(skill.publicationApproved,false)
  assert.deepEqual(Object.keys(skill.files),['SKILL.md'])
  assert.ok(read(dir+'memo.md').toString().trim())
  return {skill,memo:hash(dir+'memo.md')}
}
export function checkAnswer(raw,expected,field){
  const answer=parse(raw)
  assert.ok(Array.isArray(answer))
  const differences=[]
  for(let i=0;i<Math.max(answer.length,expected.length);i++){
    const a=answer[i],e=expected[i]
    if(!equal(a,e)) differences.push({position:i+1,expected:e,actual:a})
  }
  return {count:answer.length,expected:expected.length,
    order:equal(answer.map(r=>r?.[field]),expected.map(r=>r[field])),
    differences,ok:differences.length===0}
}

export function score(){
  const key=keys()
  assert.deepEqual(key,parse(read('evidence/keys.json')))
  const trials=ids.map(id=>{
    const {skill,memo}=inspect(id)
    const d=id.startsWith('D'),extra=key.extra[Number(id[1])-1]
    const targets=d?[key.meter,extra.expected]:[key.first,key.second]
    const dir='records/'+id+'/'
    const answers=['answer','change'].map((label,i)=>{
      const path=dir+label+'.json'
      const input=i?(d?extra.id:'change'):'request'
      try {
        const raw=read(path)
        const check=checkAnswer(raw,targets[i],d?'c':'id')
        const details=d&&check.ok?(i?compareExtra(parse(raw),targets[i]):grade(parse(raw))).byId:undefined
        return {input,sha256:hash(path),...check,...(details?{details}:{})}
      } catch(e){return {input,ok:false,error:e.message}}
    })
    const ok=skill.staticChecksPassed&&answers.every(a=>a.ok)
    const impact=!d&&ok?changes(...['answer','change'].map(x=>parse(read(dir+x+'.json')))):undefined
    return {id,skill,memo,answers,...(impact?{impact}:{}),ok}
  })
  assert.equal(new Set(trials.map(t=>t.skill.sha256)).size,6)
  assert.equal(new Set(trials.map(t=>t.memo)).size,6)
  return {trials,all:trials.every(t=>t.ok)}
}
if(import.meta.main){
  const report=score()
  console.log(JSON.stringify(report,null,2))
  if(!report.all) process.exitCode=1
}

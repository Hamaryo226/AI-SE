import {display} from './pages.mjs'
// Local, read-only packet construction. Only the guide digest is included in the study.
import {homedir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {controlBytes,digest,parseJson} from '../verified/src/policy.mjs'

export const root=import.meta.dirname
export const official=join(homedir(),'.codex/plugins/cache/claude-cowork/anthropic-skills/1.0.0/skills/skill-creator/SKILL.md')
export const guide='../verified/skills/ai-se-skill-factory/SKILL.md'
export const raw=k=>controlBytes(join(root,k),8*1024*1024)
export const json=k=>parseJson(raw(k+'.json'))
export const utf=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)
const text=k=>utf(raw(k))
const section=(title,body)=>'【'+title+'】\n'+body+'\n'
export const outputs=job=>job.task==='use'?['answers/'+job.id+'.json']:
  job.task==='create'?['work/'+job.id+'/SKILL.md','work/'+job.id+'/note.md']:['work/'+job.id+'.md']
export function checkedSupplement(value){
  assert(value.trim()&&[...value].length<=800, "補足が条件外のため改善後の比較は不成立")
  return value
}
export function packet(plan,job,source=official){
  const {task,arm,stage}=job
  if(task==='use'){
    const input=section('利用課題',text('task/exam.md'))
    if(arm==='N')return input
    const creator=plan.jobs.find(j=>j.task==='create'&&j.arm===arm&&j.stage===stage&&j.trial===job.trial)
    return input+section('割り当てられた業務スキル',text(outputs(creator)[0]))
  }
  const style=plan.guides[arm]
  const bytes=style.kind==='official'?controlBytes(source):raw(guide)
  assert.equal(digest(bytes),style.sha256)
  let body=section('作成依頼',text('task/brief.md'))+section('作成指針本文',utf(bytes))
  if(task==='amend'){
    const initial=plan.jobs.filter(j=>j.task==='create'&&j.arm===arm&&j.stage==='initial').sort((a,b)=>a.trial-b.trial)
    for(const [i,j] of initial.entries())body+=section('初版'+(i+1),outputs(j).map(text).join('\n'))
    return body+section('共通練習と助言',text('task/practice.md'))
  }
  if(stage==='revised'){
    const supplement=plan.jobs.find(j=>j.arm===arm&&j.task==='amend')
    body+=section('試験用補足',checkedSupplement(text(outputs(supplement)[0])))
  }
  return body
}

if(import.meta.main){
  try{
    const plan=json('plan')
    const [id]=process.argv.slice(2)
    const job=plan.jobs.find(j=>j.id===id)
    const data=packet(plan,job)
    const stage=job.task==='create'?job.stage:job.task
    const chain=json('evidence/'+stage)
    assert.equal(digest(data),chain.inputs[id])
    display(data,Number(process.argv[3]))
  }catch{console.error('割当と固定資料を確認してください。');process.exitCode=1}
}

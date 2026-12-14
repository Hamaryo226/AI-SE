// Reconstruct this experiment only. Does not start an AI product or execute contributed SKILL files.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {checkMarks,differences} from '../src/blind-study.mjs'
import {evaluateAnswer,checkExpected} from '../src/availability.mjs'
import assert from 'node:assert/strict'
const root=join(base,'evidence/factory-v7')
const get=(...k)=>fs.readFileSync(join(root,...k),'utf8')
const parse=(...k)=>read(join(root,...k))
const sha=(...k)=>digest(get(...k))
const ids=letters=>[...letters].flatMap(letter=>[1,2,3].map(i=>letter+i))
const skill=id=>get('drafts',id,'ai-se-availability/SKILL.md')
export const created=()=>Object.fromEntries(ids('abcd').map(id=>[id,skill(id)+'\n## 審査メモ\n'+get('drafts',id,'note.md')]))
export const answers=folder=>Object.fromEntries(ids(folder==='practice'?'nab':'nabcd').map(id=>[id,get(folder,id+'.json')]))
export function trialFiles(letters){
  const files={}
  for(const id of ids(letters)){
    const inspection=inspectSkill(join(root,'drafts',id,'ai-se-availability'))
    assert.equal(inspection.staticChecksPassed,true)
    assert.equal(inspection.publicationApproved,false)
    const note=get('drafts',id,'note.md')
    assert.ok([...skill(id)].length<=2000&&[...note].length<=1000&&note.trim())
    files[id]={body:inspection.sha256,note:digest(note)}
  }
  return files
}
export function measure(folder){
  const exam=folder==='practice'?'dev':'exam'
  const expected=parse(exam,'expected.json')
  const groups={}
  for(const [id,answer] of Object.entries(answers(folder))){
    const letter=id[0]
    const entry=groups[letter]??={passed:0,matched:0,total:0,results:[]}
    const result=evaluateAnswer(answer,expected)
    entry.passed+=Number(result.passed)
    entry.matched+=result.matched
    entry.total+=result.total
    entry.results.push({id,sha256:digest(answer),skill:letter==='n'?null:digest(skill(id)),...result})
  }
  return groups
}
export function verifyInput(){
  const locked=parse('locked.json')
  const record=parse('frozen.json')
  assert.equal(record.locked,sha('locked.json'))
  assert.equal(record.initial,sha('initial.json'))
  assert.ok(Date.parse(locked.at)<=Date.parse(parse('initial.json').at)&&Date.parse(parse('initial.json').at)<=Date.parse(record.at))
  for(const name of ['question.md','oracle.mjs','expected.json','rubric.md'])
    assert.equal(locked.test[name],sha('exam',name))
  for(const [name,hash] of Object.entries(locked.inputs)){
    assert.ok(['brief.md','assignment.md','protocol.md','creation-key.md','../../examples/reservation/catalog.txt',
      'dev/question.md','dev/oracle.mjs','dev/expected.json','dev/rubric.md'].includes(name))
    assert.equal(hash,sha(name))
  }
  assert.equal(Object.keys(locked.inputs).length,9)
  assert.equal(locked.guides.p,parse('../factory-v6/guide.json').prefixSHA256)
  assert.equal(locked.guides.q,sha('../factory-v6/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md'))
  assert.deepEqual(parse('initial.json').files,trialFiles('ab'))
  assert.deepEqual(record.files,trialFiles('abcd'))
  for(const key of ['p','q']){
    for(const name of ['overlay.md','rationale.md']){
      const file=get('feedback',key,name)
      assert.ok(file.trim()&&[...file].length<=600)
      assert.equal(record.feedback[key][name],digest(file))
    }
  }
  const candidate=inspectSkill(join(root,'ai-se-skill-factory'))
  assert.ok(candidate.staticChecksPassed&&!candidate.publicationApproved)
  assert.equal(candidate.sha256,record.feedback.q.combined)
  assert.equal(record.feedback.q.combined,digest(get('../factory-v6/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md')+'\n## 作成指針への補足\n\n'+get('feedback/q/overlay.md')))
  for(const name of ['edit.md','instruction.md','feedback/shared.json','practice-key.json'])
    assert.equal(record.common[name],sha(name))
}
function review(kind,packets,width){
  const record=parse(kind,'key.json')
  const marks=parse(kind,'marks.json')
  const rows=checkMarks(packets,record,marks,width)
  const groups={}
  for(const row of rows){
    const g=groups[row.id[0]]??={sum:0,max:width*3,critical:[],axes:Array(width).fill(0)}
    g.sum+=row.sum
    if(row.critical)g.critical.push(row.id)
    row.points.forEach((v,i)=>{g.axes[i]+=v})
  }
  return {groups,rows,marksHash:sha(kind,'marks.json')}
}
function checkFeedback(dev){
  const packet=answers('practice')
  const {key,keyHash}=parse('practice-key.json')
  assert.equal(digest(JSON.stringify(key)),keyHash)
  assert.deepEqual(key.map(k=>k.id).sort(),Object.keys(packet).sort())
  const raw=key.map(({code,id,sha256},i)=>{
    assert.equal(code,String.fromCharCode(65+i))
    assert.equal(sha256,digest(packet[id]))
    return {code,answer:packet[id],check:dev[id[0]].results[+id[1]-1].differences}
  })
  assert.deepEqual(raw,parse('feedback/shared.json'))
}
export function verifyOracles(){
  const pins={dev:'3055853fb578c1bf8d2161055b1fef55f38834367038c444bed0f75faf83a79d',
    exam:'365d38b353300ffede5a2f9af866ad058dfad0f02dd62ae9c375011d87b05719'}
  for(const [name,hash] of Object.entries(pins)){
    assert.equal(sha(name,'oracle.mjs'),hash)
    const output=execFileSync(process.execPath,[join(root,name,'oracle.mjs')],{encoding:'utf8',timeout:10000})
    checkExpected(parse(name,'expected.json'),JSON.parse(output))
  }
}
// Exploratory only. Reviewers saw the note without the rows and used a binary scale.
function reviewSummaries(){
  const notes=Object.fromEntries(Object.entries(answers('answers')).map(([k,v])=>[k,JSON.parse(v).note]))
  const [first,second]=['summary1','summary2'].map(name=>{
    const marks=review(name,notes,4)
    for(const row of marks.rows){
      assert.ok(row.points.every(p=>p===1||p===0))
      const g=marks.groups[row.id[0]]
      g.complete=(g.complete??0)+Number(row.sum===4&&!row.critical)
    }
    return marks
  })
  assert.notDeepEqual(first.rows.map(r=>r.code),second.rows.map(r=>r.code))
  return {rubric:sha('summary-key.md'),first,second,differences:differences(first.rows,second.rows)}
}
export function study(){
  verifyInput()
  verifyOracles()
  const practice=measure('practice')
  checkFeedback(practice)
  const final=measure('answers')
  const a=review('judge1',answers('answers'),4),b=review('judge2',answers('answers'),4)
  assert.notDeepEqual(a.rows.map(r=>r.code),b.rows.map(r=>r.code))
  const creation=review('creation',created(),6)
  const creation2=review('creation2',created(),6)
  assert.notDeepEqual(creation.rows.map(r=>r.code),creation2.rows.map(r=>r.code))
  const creationDifferences=differences(creation.rows,creation2.rows)
  const discrepancies=differences(a.rows,b.rows)
  const groups=summarize(final,a,b,creation,creation2)
  return {scope:'固定した評価用資料の再集計。製品の動作、モデル間比較、人間の受入を含まない。',groups,
    practice,final,creation,creation2,creationDifferences,judge1:a,judge2:b,discrepancies,exploratory:reviewSummaries(),publicationApproved:false}
}
export function summarize(final,a,b,creation,creation2){
  const groups={}
  for(const [id,g] of Object.entries(final)){
    const major=new Set([...a.groups[id].critical,...b.groups[id].critical,...(creation.groups[id]?.critical??[]),...(creation2.groups[id]?.critical??[])])
    groups[id]={exact:g.passed,rows:g.matched,outOf:g.total,invalidFormat:g.results.filter(r=>!r.format).map(r=>r.id),flagged:[...major].sort(),returnForReview:major.size>0,
      exactWithoutCritical:g.results.filter(r=>r.passed&&!major.has(r.id)).length,
      explanation:[a.groups[id].sum,b.groups[id].sum],creation:id==='n'?null:[creation.groups[id].sum,creation2.groups[id].sum]}
  }
  return groups
}
if(import.meta.main)console.log(JSON.stringify(study(),null,2))

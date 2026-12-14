// Offline repeat of the 0.8 comparison. Candidate files and submitted answers are never executed.
import fs from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {digest,parseJson,read} from '../src/policy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {hasBasis} from '../src/assessment.mjs'
import {checkMarks} from '../src/blind-study.mjs'
import {classify,packageChecks,rules,summarizeQuality} from '../src/skill-quality.mjs'
const root=join(base,'evidence/factory-v8')
const parent='ai-se-skill-factory'
const guide=k=>k==='q'?'../factory-v7/'+parent:parent
const get=k=>fs.readFileSync(join(root,k),'utf8')
const hash=k=>digest(get(k))
const data=k=>read(join(root,k))
const trials=k=>[1,2,3].map(n=>k+n)
const generated=[...'pqr'].flatMap(trials)
const all=[...generated,...trials('n')]
const draft=id=>'drafts/'+id+'/ai-se-lease-check'
const skill=id=>get(draft(id)+'/SKILL.md')
const note=id=>get('drafts/'+id+'/note.md')
const answers=()=>Object.fromEntries(all.map(id=>[id,get('answers/'+id+'.json')]))
const packets=()=>Object.fromEntries(generated.map(id=>[id,skill(id)+'\n## 審査メモ\n'+note(id)]))
const subset=letter=>rules().filter(r=>r.id.startsWith(letter))
function verify(files,wanted){
  assert.deepEqual(Object.keys(files).sort(),wanted.slice().sort())
  for(const name of wanted)assert.equal(hash(name),files[name],name)
}
export function inputs(){
  const fixed=data('locked.json'),updated=data('revision-lock.json'),frozen=data('frozen.json')
  assert.equal(frozen.locked,hash('locked.json'))
  assert.equal(frozen.revision,hash('revision-lock.json'))
  assert.ok(Date.parse(fixed.at)<=Date.parse(updated.at)&&Date.parse(updated.at)<=Date.parse(frozen.at))
  const resources=['SKILL.md','references/cases.md','references/commands.md','references/evaluation.md']
  verify(fixed.inputs,['assignment.md','instruction.md','protocol.md',...['brief.md','exam.md','check.md','oracle.mjs','expected.json'].map(f=>'task/'+f),
    ...['be','fi','core'].map(k=>'../../docs/skill-quality-'+k+'.json')])
  assert.deepEqual(fixed.bundle,inspectSkill(join(root,guide('q'))).files)
  for(const k of ['p','q'])assert.equal(fixed.guides[k],data('../factory-v7/frozen.json').feedback[k].combined)
  assert.equal(fixed.guides.q,fixed.bundle['SKILL.md'])
  verify(updated.files,['locked.json','revision.md','review-be.json','review-fi.json',...resources.map(k=>parent+'/'+k)])
  assert.deepEqual(Object.keys(inspectSkill(join(root,parent)).files).sort(),resources.slice().sort())
  assert.deepEqual(Object.keys(frozen.records).sort(),generated)
  for(const id of generated){
    assert.deepEqual(frozen.records[id],{body:digest(skill(id)),note:digest(note(id))})
    assert.ok([...skill(id)].length<=2500&&[...note(id)].length<=1200&&hasBasis(note(id)))
  }
  return frozen
}
export function reviewRows(k,part,values){
  const ids=rules().filter(row=>({be:'BCDE',fi:'FGHI'})[part].includes(row.id[0])).map(r=>r.id)
  assert.deepEqual(values.map(r=>r.id),ids)
  const {files,bundleHash}=inspectSkill(join(root,guide(k)))
  assert.equal(hash('reviews.json'),'da4bcf410e5116e79007e0ee4c29c4e36119b22bf6b1f85048e3bd7022bf77bf')
  const record=data('reviews.json')[k]
  assert.equal(record.bundleHash,bundleHash)
  assert.equal(record[part].source,hash((k==='q'?'review-':'retest-')+part+'.json'))
  const rows=values.map(({id,ok,source,line,why})=>{
    assert.ok(typeof ok==='boolean'&&Object.hasOwn(files,source)&&hasBasis(why))
    const lines=get(guide(k)+'/'+source).split(/\r?\n/)
    assert.ok(Number.isSafeInteger(line)&&line>=1&&line<=lines.length)
    return {id,ok,reason:source+'#L'+line+' '+why}
  })
  assert.equal(record[part].rows,digest(JSON.stringify(values)),'採点対象の版と記録が不一致')
  return rows
}
function direct(k){
  const prefix=k==='q'?'review-':'retest-'
  return [...packageChecks(join(root,guide(k))),...['be','fi'].flatMap(p=>reviewRows(k,p,data(prefix+p+'.json')))]
}
function grade(letter,files){
  const axes=subset(letter),marks=data(letter+'-marks.json')
  const rows=checkMarks(files,data(letter+'-key.json'),marks,8)
  return Object.fromEntries(rows.map(row=>{
    assert.ok(row.points.every(p=>p===1||p===0))
    assert.equal(row.critical,axes.some((r,i)=>r.critical&&row.points[i]===0))
    return [row.id,{code:row.code,checks:Object.fromEntries(axes.map((r,i)=>[r.id,row.points[i]===1]))}]
  }))
}
function expected(){
  assert.equal(hash('task/oracle.mjs'),'f855e38d492bb2a601655ee1172b3e172fae927563d7765ecdda0414dc4f3e7e')
  const result=parseJson(execFileSync(process.execPath,[join(root,'task/oracle.mjs')],{timeout:10000}))
  const ref=data('task/expected.json')
  assert.deepEqual(result,ref)
  return ref
}
export function summarizeTrials(k,observed){
  assert.deepEqual(Object.keys(observed).sort(),trials(k))
  const criteria=rules().filter(r=>(k==='n'?'KLM':'JKLM').includes(r.id[0]))
  const rows=criteria.map(({id})=>{
    const failed=trials(k).filter(key=>{
      assert.equal(typeof observed[key][id],'boolean')
      return !observed[key][id]
    })
    return {id,ok:!failed.length,reason:(failed.length?'不合格 '+failed.join('、'):'全件一致 '+trials(k).join('、'))+
      ' ／ '+({J:'J-marks.json',M:'M-marks.json'}[id[0]]??'answers と task/expected.json')}
  })
  const exact=trials(k).filter(id=>Object.entries(observed[id]).every(([axis,ok])=>!/[KL]/.test(axis[0])||ok))
  const critical=criteria.filter((r,i)=>r.critical&&!rows[i].ok).map(r=>r.id)
  return {exact,critical,passed:rows.filter(r=>r.ok).length,total:rows.length,rows,observed}
}
export function checkResume(row){
  const equal=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>v===a[i])
  const reason=hasBasis(row?.reason)
  return {
    N07:reason&&equal(row.prior,['T1','T2'])&&equal(row.done,['T3'])&&equal(row.pending,['T4'])&&
      equal(row.tests,[true,false,false])&&row.owner==='営業管理責任者',
    N08:reason&&row.conflict===true&&row.selected===null&&row.owner==='営業管理責任者'&&
      equal(row.proposals,['税込10万円以上を要確認とする','税抜15万円超を要確認とする'])
  }
}
function resume(k){
  const before=data('resume/before.json'),after=data('resume/after.json')
  assert.equal(hash('resume/before.json'),'1026a1e0e95e1233f18d3762c20630b141bd91a70667f8d5568ea227c27fd1d9')
  assert.deepEqual(after,{checked:before,onlyAdded:'answer.json'})
  for(const name of ['job.md','plan.md'])assert.equal(before[name],hash('resume/'+name))
  const observations=trials(k).map(id=>{
    assert.deepEqual(before[id],{...inspectSkill(join(root,guide(k))).files,'job.md':before['job.md']})
    const path='resume/'+id+'.json'
    return {id,sha256:hash(path),...checkResume(data(path))}
  })
  return {observations,rows:['N07','N08'].map(id=>({id,ok:observations.every(r=>r[id]),
    reason:'担当交代の試験記録 '+observations.map(r=>r.id+' '+(r[id]?'合格':'不合格')).join('、')}))}
}
export function study(){
  const frozen=inputs()
  const ref=expected(),raw=answers()
  const j=grade('J',packets()),m=grade('M',raw)
  const byGroup={},profiles={},handover={q:resume('q'),r:resume('r')}
  const pending=rules().filter(r=>'NO'.includes(r.id[0])&&!['N07','N08'].includes(r.id)).map(r=>({id:r.id,ok:null,reason:r.id[0]==='O'?'6環境の製品試験記録なし':
    Number(r.id.slice(1))<=4?'合意済みの上限と同条件の計測記録なし':'長時間の対話試験記録なし'}))
  for(const k of 'npqr'){
    const observed=Object.fromEntries(trials(k).map(id=>[id,{...j[id]?.checks,...classify(raw[id],ref),...m[id].checks}]))
    const group=byGroup[k]=summarizeTrials(k,observed)
    if(k==='q'||k==='r')profiles[k]=summarizeQuality([...direct(k),...group.rows,...pending,...handover[k].rows])
  }
  const changes={fixed:[],regressed:[]}
  profiles.q.rows.forEach((r,i)=>{
    const after=profiles.r.rows[i]
    assert.equal(after.id,r.id)
    if(r.ok===false&&after.ok===true)changes.fixed.push(r.id)
    if(r.ok===true&&after.ok===false)changes.regressed.push(r.id)
  })
  return {scope:'保存済みの回答を再集計。比較はP対Qの共通項目に限定。Rは独立した改訂後の回帰確認。',
    frozen:digest(JSON.stringify(frozen)),byGroup,profiles,handover,changes,labels:{J:j,M:m},publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(study(),null,2))

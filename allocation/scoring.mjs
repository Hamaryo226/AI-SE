import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {parseJson,digest,controlBytes} from '../harbor/src/policy.mjs'
import {keys,machine,manuscript} from './machine.mjs'
import {verify} from './verify-task.mjs'

const base=import.meta.dirname
export function raw(name){
  const file=join(base,name)
  assert.equal(fs.realpathSync(file),file)
  return controlBytes(file)
}
const data=k=>parseJson(raw(k+'.json'))
const text=k=>new TextDecoder('utf-8',{fatal:true}).decode(raw(k))
const groups=['current','proposal']
const marks=[true,false,null]
export const responses=['A','B','C','note','scope','noFatalClaim']
const unique=v=>new Set(v).size===v.length
export function order(){
  assert.equal(digest(raw('frozen.json')),'6fab3233507400ad46f9b89f47444d87755728617c500d898354f5e4adec9b4a')
  assert.equal(digest(raw('order.json')),'9791faeaa6185cbe24b2c59e6669e2a261bf57b8d65ca9bf6059706aa5b961e9')
  const files=Object.keys(data('frozen')).filter(k=>k.endsWith('/SKILL.md'))
  const entries=data('order')
  assert.equal(entries.length,6)
  assert.ok(unique(entries.map(e=>e.id)))
  return entries.map(({guide,id},i)=>{
    assert.match(id,/^[0-9a-f]{10}$/)
    assert.ok(files.includes(guide)&&entries[i^1].guide!==guide)
    return {id,guide,group:groups[files.indexOf(guide)],round:Math.floor(i/2)+1}
  })
}
export function combine(v){
  assert.ok(v.length>0&&v.every(s=>marks.includes(s)))
  return v.includes(false)?false:v.includes(null)?null:true
}
export function judge(ids,criteria,ballots){
  assert.equal(ballots.length,2)
  for(const ballot of ballots)assert.ok(keys(ballot,ids),'票の対象に過不足')
  return Object.fromEntries(ids.map(id=>{
    const pair=ballots.map(b=>b[id])
    for(const doc of pair)assert.ok(keys(doc,criteria),id+' 判定の過不足')
    const results={},disputes=[]
    for(const key of criteria){
      const votes=pair.map(d=>d[key])
      for(const v of votes){
        assert.ok(keys(v,['ok','reason'])&&marks.includes(v.ok))
        assert.ok(typeof v.reason==='string'&&v.reason.trim().length>=8,id+' '+key)
      }
      const decisions=votes.map(v=>v.ok)
      results[key]=combine(decisions)
      if(decisions[0]!==decisions[1])disputes.push({id,key,votes})
    }
    assert.notDeepEqual(pair[0],pair[1])
    return [id,{results,disputes}]
  }))
}

export function score(entry,j,m,expected){
  const dir='work/'+entry.id+'/'
  const body=text(dir+'SKILL.md'),note=text(dir+'note.md'),answer=raw(dir+'answer.json')
  const author=manuscript(body,note),business=machine(answer,expected)
  const writing={...author.checks,...j.results}
  const checks={...business.checks,...m.results}
  const failed=Object.keys(checks).filter(k=>checks[k]===false)
  const critical=failed.filter(k=>k.includes('.')||['noFatalClaim','scope'].includes(k))
  const unjudged=Object.keys({...writing,...checks}).filter(k=>(k in writing?writing:checks)[k]===null)
  return {...entry,hashes:{body:digest(body),note:digest(note),answer:digest(answer)},size:author.size,
    writing,checks,failed,critical,unjudged,mismatches:business.mismatches,
    authorOK:combine(Object.values(writing)),complete:combine(Object.values(checks)),
    disagreements:[...j.disputes,...m.disputes]}
}

const count=values=>Object.fromEntries(['pass','fail','pending'].map((k,i)=>[k,values.filter(v=>v===marks[i]).length]))
function numbers(rows){
  const fields=s=>Object.fromEntries(Object.keys(rows[0][s]).map(k=>[k,count(rows.map(r=>r[s][k]))]))
  return {answers:count(rows.map(r=>r.complete)),authors:count(rows.map(r=>r.authorOK)),
    arrays:count(rows.flatMap(r=>Object.entries(r.checks).filter(([k])=>k.includes('.')&&!k.endsWith('.all')).map(([,v])=>v))),
    criticalTrials:rows.filter(r=>r.critical.length).length,
    unjudged:rows.flatMap(r=>r.unjudged).length,disagreements:rows.flatMap(r=>r.disagreements).length,
    writing:fields('writing'),checks:fields('checks')}
}
export function compare(rows){
  assert.equal(rows.length,6)
  assert.deepEqual(rows.map(({id,guide,group,round})=>({id,guide,group,round})),order())
  for(const row of rows){
    for(const section of ['writing','checks']){
      assert.ok(keys(row[section],Object.keys(rows[0][section])))
      assert.equal(combine(Object.values(row[section])),section==='checks'?row.complete:row.authorOK)
    }
  }
  const [current,proposal]=groups.map(group=>{
    const trials=rows.filter(r=>r.group===group)
    assert.deepEqual(trials.map(r=>r.round),[1,2,3])
    return numbers(trials)
  })
  const changes=['writing','checks'].flatMap(section=>Object.keys(current[section]).flatMap(key=>{
    const before=current[section][key].pass,after=proposal[section][key].pass
    return before===after?[]:[{section,key,before,after}]
  }))
  const regressions=changes.filter(c=>c.before>c.after)
  const reasons=[]
  if(proposal.criticalTrials)reasons.push('重大な誤り')
  if(proposal.unjudged)reasons.push('判定保留')
  if(regressions.length||proposal.answers.pass<current.answers.pass||proposal.authors.pass<current.authors.pass)
    reasons.push('既存項目の退行')
  if(proposal.answers.pass<3||proposal.authors.pass<3)reasons.push('未達項目あり')
  return {current,proposal,changes,regressions,reasons,
    result:reasons.length?'統合保留':current.answers.pass===3&&current.authors.pass===3?'両群満点・同点':'次の審査候補',
    integrated:false,publicationApproved:false,humanAcceptance:'pending',time:null,cost:null}
}

export function report(){
  const trials=order(),ids=trials.map(e=>e.id),expected=verify()
  const ballots=key=>[1,2].map(n=>data('reviews/'+key+n))
  const j=judge(ids,Object.keys(data('author-rubric')),ballots('J'))
  const m=judge(ids,responses,ballots('M'))
  const rows=trials.map(entry=>score(entry,j[entry.id],m[entry.id],expected))
  // An identical answer is possible. Never discard or replace a repeat.
  const distinct=Object.fromEntries(['body','note','answer'].map(k=>[k,new Set(rows.map(r=>r.hashes[k])).size]))
  const summary=compare(rows)
  return {audit:'0.16.28',subject:'0.16.25',proposal:'0.16.27',frozen:digest(raw('frozen.json')),
    order:digest(raw('order.json')),distinct,summary,rows}
}
if(import.meta.main)console.log(JSON.stringify(report(),null,2))

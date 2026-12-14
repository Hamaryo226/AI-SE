import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {digest,parseJson} from '../src/policy.mjs'
import {classify} from '../src/skill-quality.mjs'
import {root,keys,text,data,runs,hash,criteria,combine,v8,inputs} from './common.mjs'

// Independent reconstruction from the printed 30-row table. The previous oracle
// uses a different representation and pairwise comparisons.
export function solve(source){
  const rows=source.split(/\r?\n/).filter(line=>/^\|R\d+\|/.test(line)).map(line=>{
    const cells=line.slice(1,-1).split('|')
    assert.equal(cells.length,11)
    const [id,contract,branch,ticket,revision,received,serial,action,verified,day]=cells
    assert.ok(['J','Q'].includes(contract)&&['交換','取消'].includes(action)&&['済','未'].includes(verified))
    return {id,contract,branch,ticket,revision:Number(revision),received:Number(received.replace(':','')),
      serial,action,verified,day:Number(day)}
  })
  assert.deepEqual(rows.map(row=>row.id).sort(),Array.from({length:30},(_,n)=>'R'+String(n+1).padStart(2,'0')))
  const compare=(x,y)=>x<y?-1:x>y?1:0
  const priority=(a,b)=>compare(a.contract,b.contract)||(a.contract==='J'?
    a.day-b.day||b.received-a.received:a.received-b.received||a.day-b.day)||compare(a.id,b.id)
  return ['A','B','C','D'].map(id=>{
    const exclude=[],hold=[],dispatch=[],live=[]
    const group=(list,key)=>Map.groupBy(list,r=>JSON.stringify(key(r))).values()
    for(const g of group(rows,r=>[r.contract,r.branch,r.ticket])){
      g.sort((a,b)=>(a.contract==='J'&&id!=='B'?
        b.revision-a.revision||b.received-a.received:b.received-a.received||b.revision-a.revision)||compare(a.id,b.id))
      live.push(g.shift())
      exclude.push(...g)
    }
    for(const g of group(live,r=>[r.contract,r.contract==='J'&&id!=='C'?r.branch:null,r.serial])){
      const cancelled=g.filter(r=>r.action==='取消')
      const exchanges=g.filter(r=>r.action==='交換')
      exclude.push(...cancelled)
      if(g[0].contract==='J'&&(cancelled.length||id!=='D'&&exchanges.some(r=>r.verified==='未'))){
        hold.push(...exchanges)
        continue
      }
      hold.push(...exchanges.filter(r=>r.verified==='未'))
      const ready=exchanges.filter(r=>r.verified==='済').sort(priority)
      if(ready.length)dispatch.push(ready.shift())
      exclude.push(...ready)
    }
    const ids=items=>items.map(r=>r.id)
    return {id,dispatch:ids(dispatch.sort(priority)),hold:ids(hold).sort(),exclude:ids(exclude).sort()}
  })
}

export function reference(){
  inputs()
  const record=data(v8+'/task/expected')
  const computed=execFileSync(process.execPath,[join(root,v8,'task/oracle.mjs')],{timeout:10000})
  assert.deepEqual(parseJson(computed),record)
  assert.deepEqual(solve(text(v8+'/task/exam.md')),record.cases.map(({basis,...rest})=>rest))
  return record
}
export function draft(n,folder='lease'){
  const body=text(folder+'/'+n+'/SKILL.md'),note=text(folder+'/'+n+'/note.md')
  assert.match(body,/^---\r?\nname: ai-se-lease-check\r?\ndescription: [^:#\r\n]+\r?\n---\r?\n\s*# \S/)
  assert.ok([...body].length<=2500&&[...note].length<=1200&&note.trim())
  return {n,body:digest(body),note:digest(note)}
}
export function packets(letter,folder='lease'){
  assert.ok(['J','M'].includes(letter))
  const drafts=runs.map(n=>draft(n,folder))
  assert.deepEqual(drafts,data(folder==='lease'?'evidence/drafts':'repair/drafts'))
  assert.equal(new Set(drafts.map(r=>r.body)).size,3)
  const result=runs.map(n=>{
    const read=k=>text(folder+'/'+n+'/'+k)
    const raw=letter==='J'?read('SKILL.md')+'\n\n'+read('note.md'):read('answer.json')
    const sha=digest(raw)
    return {code:sha.slice(0,12),n,sha,raw}
  }).sort((a,b)=>a.code<b.code?-1:1)
  assert.equal(new Set(result.map(r=>r.code)).size,3)
  return result
}
export function review(letter,files,marks){
  const ids=criteria(letter).map(r=>r.id)
  assert.equal(marks.length,2)
  for(const reviewer of marks)keys(reviewer,files.map(f=>f.code))
  const out={}
  for(const {n,code} of files){
    const pair=marks.map(r=>r[code])
    for(const r of pair)keys(r,ids)
    assert.notEqual(hash(pair[0]),hash(pair[1]))
    out[n]=Object.fromEntries(ids.map(id=>{
      const ballots=pair.map(doc=>doc[id])
      for(const b of ballots){
        keys(b,['ok','reason'])
        assert.ok(typeof b.reason==='string'&&b.reason.trim().length>=8)
      }
      return [id,combine(ballots.map(b=>b.ok))]
    }))
  }
  return out
}
export function lease(folder='lease'){
  assert.ok(['lease','repair'].includes(folder))
  const expected=reference()
  const groups={}
  for(const letter of ['J','M']){
    const files=packets(letter,folder)
    assert.deepEqual(files.map(({raw,...row})=>row),data((folder==='lease'?'evidence/':'repair/')+letter+'-key'))
    groups[letter]=review(letter,files,[1,2].map(i=>data(folder+'/'+letter+i)))
  }
  const observed=runs.map(n=>{
    const raw=text(folder+'/'+n+'/answer.json')
    const marks=classify(raw,expected)
    return {n,...draft(n,folder),answer:digest(raw),exact:Object.values(marks).every(Boolean),
      values:{...groups.J[n],...marks,...groups.M[n]}}
  })
  const rows=criteria('JKLM').map(({id})=>{
    const votes=observed.map(r=>r.values[id])
    const reason=({J:'生成物と審査メモの独立審査',M:'業務説明の独立審査'})[id[0]]??'全30行の4条件を二つの正解計算と照合'
    return {id,ok:combine(votes),reason:reason+'。試行順 '+votes.map(v=>v===null?'保留':v?'合格':'不合格').join('、')}
  })
  return {observed,rows,exact:observed.filter(r=>r.exact).length}
}

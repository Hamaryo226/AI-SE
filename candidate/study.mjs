import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {digest,parseJson} from '../src/policy.mjs'
import {root,data} from './portfolio.mjs'
const files={
  'brief.md':'5a507c924812208c6a0c5d5d7e9658567c337bd5e58faeafcf6d0d4c370df5a7',
  'trial.md':'4690791c7634ebaa42b106a1aaad12ef7ad0c161801ec2b7a813296e4a9d2574',
  'key.json':'b6fb12966ce4000a5fdb90622c6f215e75276c88189c0c2b84c424b171c63e49'
}
const read=k=>fs.readFileSync(join(root,'study',k),'utf8')
const keys=o=>o&&typeof o==='object'?Object.keys(o).sort():[]
const unique=(a,key,id)=>{
  const matches=Array.isArray(a)?a.filter(row=>row?.[key]===id):[]
  return matches.length===1?matches[0]:null
}
export function grade(raw,expected){
  let result
  try{result=parseJson(raw)}catch{return {exact:false,points:0,error:'JSON形式不正'}}
  const list=value=>Array.isArray(value)?value:[]
  const shape=o=>list(o?.orders).map(group=>[group?.order,list(group?.items).map(item=>item?.line)])
  const envelope=same(keys(result),keys(expected))&&result.batch===expected.batch&&same(shape(result),shape(expected))
  let points=envelope?10:0
  const misses=[]
  for(const order of expected.orders){
    const row=unique(result?.orders,'order',order.order)
    if(same(keys(row),keys(order))&&Array.isArray(row.items)&&row.decision===order.decision)points+=5
    else misses.push(order.order)
    for(const item of order.items){
      if(same(unique(row?.items,'line',item.line),item))points+=7
      else misses.push(order.order+'/'+item.line)
    }
  }
  return {exact:same(result,expected),points,envelope,misses}
}

// Independent calculation for the sealed exercise. Not a reader for customer data.
export function calculate(text){
  const capture=re=>text.match(re)[1]
  const batch=capture(/^便ID　(\S+)/m)
  const cutoff=capture(/^締め　([0-9: -]+?) *$/m)
  const ship=capture(/^出荷日　(\S+)/m)
  const limit=new Date(Date.parse(ship+'T00:00:00Z')+2*86400000).toISOString().slice(0,10)
  const cells=Array.from(text.matchAll(/^\| (.+?) \|$/gm),m=>m[1].split(' | '))
  const lines=cells.filter(a=>a.length===5&&a[0]!=='注文ID')
  const records=cells.filter(a=>a.length===9&&a[0]!=='受付ID')
  const receipts=new Map()
  for(const row of records){
    if(receipts.has(row[0])&&!same(row,receipts.get(row[0])))return {error:'NEED_SNAPSHOT'}
    receipts.set(row[0],row)
  }
  const orders=[]
  for(const [order,group] of Map.groupBy(lines,row=>row[0])){
    const items=group.map(([,line,,serial,prior])=>{
      const choices=[...receipts.values()].filter(([,oid,l,received,v])=>
        order===oid&&line===l&&received<=cutoff&&Number(v)>Number(prior))
      const max=Math.max(...choices.map(row=>Number(row[4])))
      const top=choices.filter(r=>Number(r[4])===max)
      const reasons=[]
      let ticket=null
      if(top.length!==1)reasons.push(top.length?'REVISION_CLASH':'NO_REPLACEMENT')
      else{
        const [id,,,,,unit,until,verdict,checked]=top[0]
        ticket=id
        if(unit!==serial)reasons.push('SERIAL')
        if(until<limit)reasons.push('SHORT_VALIDITY')
        if(verdict!=='適合')reasons.push('FAILED')
        if(checked!=='済')reasons.push('UNCHECKED')
      }
      return {line,ticket,reasons,decision:reasons.length?'HOLD':'SHIP'}
    })
    if(group[0][2]==='不可'&&items.some(r=>r.decision==='HOLD')){
      for(const row of items)if(!row.reasons.length){
        row.reasons.push('GROUP_HOLD')
        row.decision='HOLD'
      }
    }
    const ship=items.filter(r=>r.decision==='SHIP').length
    orders.push({order,items,decision:ship===items.length?'ALL':ship?'PART':'NONE'})
  }
  return {batch,orders}
}

export function authorScore(marks,criteria,body,memo){
  assert.deepEqual(Object.keys(marks).sort(),criteria.map(c=>c.id))
  const missing=[],fail=[]
  let points=0
  for(const c of criteria){
    const {ok,reason}=marks[c.id]
    assert.equal(typeof reason,'string')
    assert.ok(reason.trim().length>=5)
    assert.ok([true,false,null].includes(ok))
    if(ok===true)points+=c.points
    if(ok===null)missing.push(c.id)
    if(ok===false)fail.push(c.id)
  }
  const critical=criteria.filter(c=>c.critical&&fail.includes(c.id)).map(c=>c.id)
  return {points,fail,missing,critical,passed:critical.length||points+5*missing.length<90?false:missing.length?null:points>=90,
    body:digest(body),memo:digest(memo)}
}
export function study(){
  for(const [k,v] of Object.entries(files))assert.equal(digest(read(k)),v)
  const {authoring,usage}=data('study/key.json')
  assert.deepEqual(calculate(read('trial.md')),usage.expected)
  const review=data('study/review.json')
  const runs=[1,2,3].map(n=>{
    const path='run'+n+'/'
    const body=read(path+'SKILL.md'),memo=read(path+'memo.md')
    const output=read(path+'answer.txt')
    const author=authorScore(review['run'+n],authoring.criteria,body,memo)
    return {n,author,result:grade(output,usage.expected),answer:digest(output)}
  })
  assert.equal(new Set(runs.map(r=>r.author.body)).size,3)
  return {factory:'4e680bfaf8a7158a4ffa660ecd046fc57651f4eb75a7e78c72ab991d61281e9a',
    files,runs,exact:runs.filter(r=>r.result.exact).length,
    operations:null,field:null,officialComparison:null,publicationApproved:false}
}

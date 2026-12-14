// Read-only overlay on the pinned AI-SE handover inventory.
import {isDeepStrictEqual} from 'node:util'
import {reconcile} from '../impact/relay/delta.mjs'
import {digest,parseJson} from '../impact/src/policy.mjs'

const categories=new Set(['直接変更','間接影響','変更不要','未調査'])
const code=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,39}$/.test(x)
const actor=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(x)
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const sortId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0
function check(ok){
  if(!ok)throw Error('照会台帳・対象・履歴の形式または整合性を確認してください')
}
function fields(obj,names){
  check(obj&&typeof obj==='object'&&Object.getPrototypeOf(obj)===Object.prototype&&
    Object.keys(obj).length===names.length&&names.every(k=>Object.hasOwn(obj,k)))
}

// Input order is receipt order. A correction must name the active answer
// at the instant of receipt. Do not repair a gap by sorting the journal.
function history(records){
  if(!records.length)return {reason:'unanswered',head:null,chain:[]}
  const chain=[]
  let head=null
  for(const record of records){
    if(record.replaces!==(head?.id??null))
      return {reason:'discontinuous',head:null,chain:[]}
    head=record
    chain.push(record.id)
  }
  return {reason:head.state,head:head.id,chain}
}

function decisions(plan,observation,items){
  const issues=new Map(),seen=new Set()
  for(const issue of plan.issues){
    fields(issue,['id','target','owner','condition'])
    check(code(issue.id)&&!issues.has(issue.id)&&items.has(issue.target)&&actor(issue.owner)&&code(issue.condition))
    issues.set(issue.id,{issue,records:[],mismatch:false})
  }
  const excluded={scope:0,version:0,issue:0}
  for(const row of observation.answers){
    fields(row,['id','project','story','issue','target','base','owner','condition','replaces','state'])
    check([row.id,row.project,row.story,row.issue,row.target,row.condition].every(code)&&
      hash(row.base)&&actor(row.owner)&&(row.replaces===null||code(row.replaces))&&
      ['open','closed'].includes(row.state))
    if(row.project!==plan.project||row.story!==plan.story){excluded.scope++;continue}
    check(!seen.has(row.id))
    seen.add(row.id)
    const group=issues.get(row.issue)
    if(!group){excluded.issue++;continue}
    const issue=group.issue
    if(row.base!==items.get(issue.target).base){excluded.version++;continue}
    if(row.target!==issue.target||row.owner!==issue.owner||row.condition!==issue.condition){
      group.mismatch=true
      continue
    }
    group.records.push(row)
  }
  const register=[...issues.values()].map(({issue,records,mismatch})=>({
    ...issue,...(mismatch?{reason:'mismatch',head:null,chain:[]}:history(records))
  })).sort(sortId)
  return {register,excluded}
}

// Keep each cause separate even when branches merge, or a cycle returns to its source.
function spread(children,seeds){
  const sets=new Map()
  let count=0
  for(const [root,origin] of seeds){
    const reached=new Set([root])
    for(const id of reached){
      check(++count<=1000000)
      if(!sets.has(id))sets.set(id,[])
      sets.get(id).push(origin)
      for(const next of children.get(id))reached.add(next)
    }
  }
  return id=>(sets.get(id)??[]).sort()
}

export function reopen(plan,observation){
  fields(plan,['project','story','items','issues'])
  fields(observation,['project','story','current','answers'])
  check(code(plan.project)&&code(plan.story)&&plan.project===observation.project&&
    plan.story===observation.story)
  for(const list of [plan.items,plan.issues,observation.current,observation.answers])
    check(Array.isArray(list)&&list.length<=100000)
  const planned=plan.items.map(item=>{
    fields(item,['id','category','owner','base','patch','needs'])
    check(categories.has(item.category))
    const {category,...row}=item
    return row
  })
  const delta=reconcile(planned,observation.current)
  const items=new Map(plan.items.map(i=>[i.id,i]))
  const children=new Map(planned.map(i=>[i.id,[]]))
  for(const item of planned)for(const id of item.needs)children.get(id)?.push(item.id)
  const {register,excluded}=decisions(plan,observation,items)
  const issuesFor=spread(children,register.filter(i=>i.reason!=='closed').map(i=>[i.target,i.id]))
  const direct=delta.hold.filter(r=>items.has(r.id)&&r.reasons.some(s=>s!=='前提が保留'))
  const conflictsFor=spread(children,direct.map(r=>[r.id,r.id]))
  const eligible=new Set(delta.inspect)
  const rows=plan.items.map(({id,category})=>{
    const issues=issuesFor(id),conflicts=conflictsFor(id)
    check(eligible.has(id)===(conflicts.length===0))
    return {id,category,issues,conflicts,inspect:!issues.length&&!conflicts.length}
  }).sort(sortId)
  return {project:plan.project,story:plan.story,rows,register,excluded,inventoryHolds:delta.hold,
    execute:false,approvalTransferred:false,humanAcceptance:'pending'}
}

// Pins must come from a separately retained source. Prefix checks detect a
// later snapshot rewriting the past, not a missing tail in every snapshot.
export function replay(packets){
  try{
    check(Array.isArray(packets)&&packets.length>=2&&packets.length<=101)
    const [baseline,...history]=packets
    let total=0
    const read=({bytes,pin})=>{
      check(Buffer.isBuffer(bytes)&&bytes.length<=8*1024*1024&&hash(pin)&&digest(bytes)===pin)
      total+=bytes.length
      check(total<=32*1024*1024)
      return parseJson(bytes)
    }
    const plan=read(baseline)
    let previous=[]
    const stages=[]
    for(const entry of history){
      const observation=read(entry)
      check(Array.isArray(observation.answers)&&previous.length<=observation.answers.length)
      for(const [i,row] of previous.entries())check(isDeepStrictEqual(observation.answers[i],row))
      const result=reopen(plan,observation)
      stages.push({observationHash:entry.pin,...result})
      previous=observation.answers
    }
    return {planHash:baseline.pin,stages,execute:false,approvalTransferred:false,humanAcceptance:'pending'}
  }catch{throw Error('再開の判定を停止しました。原本と照会履歴を確認してください')}
}

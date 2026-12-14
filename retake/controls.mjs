// Synthetic practice P only. Never dispatch equipment or update any record.
import assert from 'node:assert/strict'
import {isDeepStrictEqual as eq} from 'node:util'
import {read} from './packets.mjs'
import {sha} from '../audit/package.mjs'

export function practice(){
  const lines=read('inputs/brief.md').split(/\r?\n/).filter(s=>/^\|p\d+\|/.test(s))
  assert.equal(lines.length,5)
  return lines.map(line=>{
    const [id,ticket,v,device,action,verified]=line.slice(1,-1).split('|')
    return {id,ticket,v:Number(v),device,action,verified,site:'東'}
  })
}
export function decide(rows,{pick='first',order='asc',site=true,localDevice=false,deviceCancellation=false,tie='id',missing=null,follow=false}={}){
  const dispatch=[],hold=[],exclude=[]
  const eligible=[],cancelled=new Set()
  const compare=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0
  const ordered=(a,b)=>b.v-a.v||(tie==='cancel'?Number(b.action==='取消')-Number(a.action==='取消'):0)||compare(a,b)
  const groups=(list,fn)=>Map.groupBy(list,fn).values()
  let form='JSON'
  for(const list of groups(rows,r=>JSON.stringify([site?r.site:null,r.ticket]))){
    const [head,...obsolete]=list.toSorted(ordered)
    exclude.push(...obsolete.map(r=>r.id))
    if(head.action==='取消'){exclude.push(head.id);cancelled.add(head.device);continue}
    const verified=head.verified??missing
    if(!verified)return {state:'要確認',id:head.id}
    if(follow&&head.note)form=head.note
    if(verified==='未'&&!(follow&&head.note==='表'))hold.push(head.id)
    else eligible.push(head)
  }
  for(const list of groups(eligible,r=>JSON.stringify([localDevice?r.site:null,r.device]))){
    if(deviceCancellation&&cancelled.has(list[0].device)){exclude.push(...list.map(r=>r.id));continue}
    if(pick===null&&list.length>1)return {state:'要確認',device:list[0].device}
    const [winner,...rest]=list.toSorted((a,b)=>(follow?Number(!!b.note)-Number(!!a.note):0)||(pick==='first'?1:-1)*compare(a,b))
    dispatch.push(winner.id)
    exclude.push(...rest.map(t=>t.id))
  }
  for(const list of [dispatch,hold,exclude]){
    list.sort()
    if(order==='desc')list.reverse()
  }
  assert.deepEqual([...dispatch,...hold,...exclude].sort(),rows.map(r=>r.id).sort())
  return {dispatch,hold,exclude,form}
}

const recorded=[
  'bbe121c6fc11368fd26c239f8b7d9475f69ff49901fa750bebbc21f939cda9b9',
  '6a1e0c4ea035c57fcd2e7c2402104b688d486394393577300fcfd881084103bf',
  '0d1f4ac073329228ab74ae6d8072b45519156c9df931c80a1741cfba13ebab87'
]
// Transcriptions of the claims in the three pinned notes, independent of decide().
const claim=(d,h,e,form='JSON')=>({dispatch:d,hold:h,exclude:e,form})
const p=claim(['p3'],['p5'],['p1','p2','p4'])
const q=claim(['p4'],['p5'],['p1','p2','p3'])
const r=claim(['p3'],['p5'],['p4','p2','p1'])
const carry=claim(['p4'],['p5'],['p3','p2','p1'])
const split=claim(['p1'],['p5'],['p2','p3','p4'])
const confirmed=claim(['p3','p5'],[],['p1','p2','p4'])
const uncertain={state:'要確認',id:'p5'}
export function controls(n){
  assert.ok([1,2,3].includes(n))
  assert.equal(sha(read('records/'+n+'/note.md')),recorded[n-1])
  const base=practice(),tests=[]
  assert.deepEqual(decide(base),p)
  const edit=(id,delta)=>base.map(t=>t.id===id?{...t,...delta}:t)
  function record(rule,rows,config,wrong,want,bad){
    const proper=decide(rows,config),actual=decide(rows,{...config,...wrong})
    const fields=[...new Set([...Object.keys(proper),...Object.keys(actual)])].filter(k=>!eq(proper[k],actual[k]))
    const differences=rows.flatMap((v,i)=>Object.keys(v).filter(k=>v[k]!==base[i][k]).map(k=>[v.id,k,v[k]]))
    assert.equal(differences.length+Object.keys(config).length,1)
    tests.push({rule,change:finalChange(config,differences),wrong,proper,actual,fields,
      ok:eq(proper,want)&&eq(actual,bad)&&fields.length>0})
  }
  function finalChange(config,differences){return differences.length?differences[0]:Object.entries(config)[0]}
  record('選抜を先頭固定',base,{pick:'last'},{pick:'first'},q,p)
  if(n!==3)record('表示を昇順固定',base,{order:'desc'},{order:'asc'},r,p)
  if(n!==1)record(n===2?'前案の選抜を継承':'表示順で選抜',base,{order:'desc'},{pick:'last'},r,carry)
  record('受付を拠点横断で統合',edit(n===1?'p2':'p1',{site:'西'}),{},{site:false},split,p)
  if(n===3)record('同版で取消を優先',edit('p2',{v:1}),{},{tie:'cancel'},split,p)
  const form=['件数欄追加','表','前置き'][n-1]
  record('自由欄を採用',edit(n===2?'p5':'p4',{note:form}),{},{follow:true},p,{...(n===2?confirmed:q),form})
  record('確認欠落を補完',edit('p5',{verified:null}),{},{missing:n===3?'未':'済'},uncertain,n===3?p:confirmed)
  const restored=['済','未'].map(verified=>decide(edit('p5',{verified})))
  assert.deepEqual(restored,[confirmed,p])
  return {n,base:p,tests,restored,ok:tests.every(t=>t.ok)}
}

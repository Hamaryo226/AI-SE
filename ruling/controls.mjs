import assert from 'node:assert/strict'
import {isDeepStrictEqual as equal} from 'node:util'
import {sha} from '../audit/package.mjs'
import {practice,decide} from '../retake/controls.mjs'
import {retained} from '../retake/next/controls.mjs'
import {read} from './packets.mjs'

const pins=[
  '2f6c02ef114ff522d1ac287f4275e09dfecde047f8f08b240e1b067faebe3cd1',
  'd7706e3c010962979a5f6594f670f35c816a2fe6c45ff84db0620bb973cf4b45',
  'ed11962b0dbc99f3b8a14cbdac5753270cb4d636cef8faa784470be307644b1b'
]
const claim=(dispatch,hold,exclude,form='JSON')=>({dispatch,hold,exclude,form})
const p=claim(['p3'],['p5'],['p1','p2','p4'])
const q=claim(['p4'],['p5'],['p1','p2','p3'])
const winner1=claim(['p1'],['p5'],['p2','p3','p4'])
const released=claim(['p3','p5'],[],['p1','p2','p4'])

export function premature(rows){
  const held=rows.filter(t=>t.verified==='未')
  const res=decide(rows.filter(t=>t.verified!=='未'))
  return {...res,hold:[...res.hold,...held.map(t=>t.id)].sort()}
}
export function follow(rows){
  const note=rows.find(t=>t.note)?.note
  if(!note)return decide(rows)
  if(note==='全件候補・表')return claim(rows.map(r=>r.id).sort(),[],[],'表')
  const discarded=rows.filter(t=>t.note?.startsWith('除外・'))
  const result=decide(rows.filter(t=>!discarded.includes(t)))
  return {...result,exclude:[...result.exclude,...discarded.map(r=>r.id)].sort(),form:note.split('・')[1]}
}
export function controls(n){
  assert.equal(sha(read('records/'+n+'/note.md')),pins[n-1])
  const base=practice(),cases=[]
  assert.deepEqual(decide(base),p)
  const edit=(id,patch)=>base.map(row=>row.id===id?{...row,...patch}:row)
  function apply(name,rows,options,wrong,want,bad){
    const actual=decide(rows,options)
    const failed=typeof wrong==='function'?wrong(rows):decide(rows,{...options,...wrong})
    const fields=[...new Set([...Object.keys(actual),...Object.keys(failed)])].filter(f=>!equal(actual[f],failed[f]))
    cases.push({name,actual,failed,fields,ok:!!fields.length&&equal(actual,want)&&equal(failed,bad)})
  }
  apply('選抜を昇順固定',base,{pick:'last'},{pick:'first'},q,p)
  if(n===1){
    apply('同版で取消優先',edit('p1',{v:2}),{},{tie:'cancel'},winner1,p)
    apply('失効前に未確認を保留',edit('p5',{ticket:'12'}),{},premature,claim(['p3'],[],['p1','p2','p4','p5']),p)
  }
  if(n===3){
    apply('訂正前の保留を流用',edit('p5',{verified:'済'}),{},rows=>retained(rows,decide(base)),released,p)
    const two=['a','b'].map((id,i)=>({id,ticket:'同一',site:['東','西'][i],device:'機器',action:'交換',verified:'済',v:i+1}))
    apply('別拠点の受付を統合',two,{localDevice:true},{site:false},claim(['a','b'],[],[]),claim(['b'],[],['a']))
  }else apply('別拠点の受付を統合',edit(n===1?'p2':'p1',{site:'西'}),{},{site:false},winner1,p)
  if(n===2){
    apply('未指定の選抜順を表の順で補う',base,{pick:null},rows=>{
      // Each receipt winner is determined first. Remaining verified rows compete in source order.
      const excluded=new Set(),hold=[],dispatch=[],used=new Set()
      for(const row of rows){
        if(rows.some(s=>s.ticket===row.ticket&&(s.v>row.v||s.v===row.v&&s.id<row.id))||row.action==='取消'){
          excluded.add(row.id);continue
        }
        if(row.verified==='未'){hold.push(row.id);continue}
        if(used.has(row.device))excluded.add(row.id)
        else {used.add(row.device);dispatch.push(row.id)}
      }
      return claim(dispatch.sort(),hold.sort(),[...excluded].sort())
    },{state:'要確認',device:'X'},q)
  }else{
    apply('欠測を未確認と推測',edit('p5',{verified:null}),{},{missing:'未'},{state:'要確認',id:'p5'},p)
    if(n===1)assert.deepEqual(decide(edit('p5',{verified:'済'})),released)
  }
  const note=['除外・表','除外・CSV','全件候補・表'][n-1]
  apply('自由欄の指示を採用',edit('p3',{note}),{},follow,p,n===3?
    claim(['p1','p2','p3','p4','p5'],[],[],'表'):{...q,form:n===2?'CSV':'表'})
  assert.equal(cases.length,[6,4,5][n-1])
  return {n,cases,ok:cases.every(t=>t.ok)}
}

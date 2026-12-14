// Harness for trusted local fixtures only. No file-backed database or HTTP server.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { parseJson } from '../src/policy.mjs'
import { createLookup, initial } from './modern/lookup.ts'

const source=readFileSync(new URL('modern/MemberApplication.java',import.meta.url),'utf8')
function select(name){
  const parts=source.split('String '+name+' = """')
  assert.equal(parts.length,2)
  const query=parts[1].split('"""')[0].trim()
  assert.match(query,/^SELECT\s/i)
  assert.doesNotMatch(query,/[;\\]/)
  assert.equal(query.split('?').length,4)
  return query.replaceAll('aise_lab.','')
}
export const queries={legacy:select('LEGACY'),current:select('CURRENT')}
export const read=file=>parseJson(readFileSync(new URL(file,import.meta.url)))
export const fixture=()=>read('cases.json')
const reject=status=>({status,row:null})
const matches=(value,pattern)=>typeof value==='string'&&pattern.test(value)
export function validBody(input){
  return input!==null&&typeof input==='object'&&!Array.isArray(input)&&
    Object.keys(input).sort().join('|')==='mode|number'&&
    ((input.mode==='legacy'&&matches(input.number,/^[0-9]{8}$/))||
    (input.mode==='current'&&matches(input.number,/^[0-9]{12}$/)))
}

// Parameterized VALUES are scoped to the one SELECT. Table aliases and joins
// come from Java. JDBC, Spring and the PostgreSQL planner are not simulated.
export function withTables({legacy,current,mapping},work){
  const params=[]
  function relation(name,columns,rows,fields){
    const projection=columns.join(',')
    const blanks='SELECT '+columns.map(()=>'NULL').join(',')+' WHERE 0'
    const tuples=rows.map(row=>{
      params.push(...fields.map(k=>row[k]))
      return '('+fields.map(()=>'?').join(',')+')'
    })
    return name+'('+projection+') AS ('+(tuples.length?'VALUES '+tuples.join(','):blanks)+')'
  }
  const memberCols=['tenant','branch','member_id','contract','fee_yen']
  const memberKeys=['tenant','branch','id','contract','fee']
  const cte=[
    relation('member_v1',memberCols,legacy,memberKeys),
    relation('member_v2',memberCols,current,memberKeys),
    relation('member_mapping',['tenant','legacy_id','member_id'],mapping,['tenant','old','id'])
  ].join(', ')
  const db=new DatabaseSync(':memory:',{readOnly:true})
  try{
    const statements=new Map(Object.entries(queries).map(([mode,sql])=>[mode,db.prepare('WITH '+cte+' '+sql)]))
    function lookup(session,text){
      const {tenant,branch,role}=session??{}
      if(!matches(tenant,/^[A-Z]$/)||!matches(branch,/^[0-9]{2}$/)||
         !['clerk','reader','approver'].includes(role))return reject(403)
      let body
      try{ body=parseJson(text) }catch{ return reject(400) }
      if(!validBody(body))return reject(400)
      const hits=statements.get(body.mode).all(...params,tenant,branch,body.number)
      if(!hits.length)return reject(404)
      const [{member_id:id,fee_yen:fee,unique_mapping:unique}]=hits
      if(hits.length!==1||unique!==1||!matches(id,/^[0-9]{12}$/)||
         !Number.isSafeInteger(fee)||fee<0||fee>9999999999)return reject(409)
      return {status:200,row:{id,fee,renew:role==='clerk'}}
    }
    return work(lookup)
  }finally{db.close()}
}

// Copy response bytes across the same asynchronous API as the UI without
// sending a request. Do not let frontend error handling swallow test failures.
export async function simulate(lookup,session,body){
  let state=initial
  const calls=[]
  const ui=createLookup(next=>{state=next},async (url,init)=>{
    calls.push({url,method:init.method,body:init.body,type:init.headers['Content-Type']})
    const {status,row}=lookup(session,init.body)
    return new Response(row===null?null:JSON.stringify(row),{
      status,headers:{'X-Member-Lookup':'1',...(row===null?{}:{'Content-Type':'application/json'})}
    })
  })
  try{
    ui.select(body.mode)
    ui.edit(body.number)
    await ui.submit()
    assert.deepEqual(calls,[{url:'/api/members/lookup',method:'POST',
      body:JSON.stringify({mode:body.mode,number:body.number}),type:'application/json'}])
    return {status:state.status,row:state.member??null}
  }finally{ui.dispose()}
}

export function replay(data=fixture()){
  const results=withTables(data,lookup=>data.cases.map(({id,session,body,expected,critical})=>{
    const observed=lookup(session,JSON.stringify(body))
    assert.deepEqual(observed,expected,id)
    return {id,critical,observed}
  }))
  assert.ok(results.length)
  assert.equal(new Set(results.map(r=>r.id)).size,results.length)
  return results
}
if(import.meta.main)console.log(JSON.stringify(replay(),null,2))

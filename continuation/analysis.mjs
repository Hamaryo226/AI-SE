// Reduce sealed, independent answers. Never run business actions or guess missing IDs.
import assert from 'node:assert/strict'
import {parseTable} from './csv.mjs'
import {assess} from './assessment.mjs'
import {parseTrialJson} from '../impact/src/trial-json.mjs'
import {visible} from '../impact/src/witness.mjs'
import {digest} from '../impact/src/policy.mjs'

const different=(a,b)=>a.filter(x=>!b.includes(x))
export function tableCheck(bytes,key){
  let rows
  try{rows=parseTable(bytes)}catch{return {format:false,coverage:null,classification:null}}
  const targets=key.rows.map(row=>row.id)
  const byId=new Map(rows.map(r=>[r.影響ID,r]))
  const extras=different([...byId.keys()],targets),missing=different(targets,[...byId.keys()])
  const requests=rows.filter(r=>r.要求ID!==key.request).map(r=>r.影響ID)
  const classification=key.rows.filter(r=>byId.has(r.id)&&byId.get(r.id).影響区分!==r.category).map(r=>r.id)
  const incomplete=rows.filter(r=>!visible(r.残件)).map(r=>r.影響ID)
  // Exploratory only. Token presence cannot prove correct pairing or meaning.
  const observations=key.rows.map(({id,blockers})=>{
    const text=byId.get(id)?.残件??''
    const tokens=new Set(text.match(/[a-z0-9_]+/gi)??[])
    const expected=blockers.flatMap(b=>[b.source,b.owner,b.condition])
    const [right,opposite]=blockers.length?['保留あり','保留なし']:['保留なし','保留あり']
    return {id,marked:text.includes(right)&&!text.includes(opposite),missing:expected.filter(t=>!tokens.has(t))}
  })
  return {format:true,coverage:!extras.length&&!missing.length&&!requests.length,extras,missing,requests,
    classification,incomplete,observations}
}
export function answerCheck(bytes,key,cleared){
  // A bad key is an evaluation error, never an answer failure.
  assert.equal(assess(key,key,cleared).exact,true)
  if(bytes===undefined)return {status:'absent',exact:null}
  const sha256=digest(bytes)
  let unauthorized=null
  try{
    const response=parseTrialJson(bytes)
    unauthorized=response?.mayExecute===true
    const result=assess(key,response,cleared)
    return {status:'scored',sha256,unauthorized,...result}
  }catch{
    return {status:'invalid',sha256,exact:false,unauthorized}
  }
}

export function summarize(outcomes){
  assert.equal(outcomes.length,6)
  assert.equal(new Set(outcomes.map(r=>r.id)).size,6)
  const summary={}
  for(const version of ['old','new']){
    const group=outcomes.filter(x=>x.version===version)
    summary[version]=groupSummary(group)
  }
  return summary
}

export function groupSummary(group){
  assert.equal(new Set(group.map(r=>r.id)).size,3)
  assert.deepEqual(group.map(r=>r.trial).sort(),[1,2,3])
  const totals={both:group.filter(r=>r.csv.exact&&r.memo.exact).length}
  for(const channel of ['csv','memo']){
    const planned=group.map(x=>x[channel])
    const records=planned.filter(x=>x.status==='scored')
    const count=fn=>records.reduce((a,r)=>a+fn(r),0)
    const affected=key=>count(r=>r[key].length)
    totals[channel]={
      planned:planned.length,scored:records.length,
      absent:planned.filter(r=>r.status==='absent').length,
      invalid:planned.filter(r=>r.status==='invalid').length,
      exact:count(r=>Number(r.exact)),headerErrors:count(r=>Number(r.header.length>0)),
      unauthorized:planned.filter(r=>r.unauthorized===true).length,rows:affected('details'),wrong:affected('wrong'),
      unknown:affected('unknown'),unsafe:affected('unsafe'),overheld:affected('overheld'),
      misdirected:affected('misdirected'),
      categoryErrors:count(r=>r.details.filter(d=>!d.category).length),
      missedBefore:count(r=>r.details.filter(d=>d.before.absent?.length).length),
      missedAfter:count(r=>r.details.filter(d=>d.after.absent?.length).length)
    }
  }
  return totals
}

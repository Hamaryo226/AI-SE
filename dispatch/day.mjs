// Offline, reviewed one-to-one mapping. No sender, database or transport.
import {isDeepStrictEqual as equal} from 'node:util'
import {digest} from '../src/policy.mjs'
import {NumberMap,validateRow,partnerRecord} from '../lab/model.mjs'

export function requireRule(condition,code){
  if(!condition)throw Error(code)
}
export const hash=value=>digest(JSON.stringify(value))
const numberKey=(tenant,id)=>tenant+'/'+id
const compare=(a,b)=>a<b?-1:a>b?1:0
const sortRows=(a,b)=>compare(a.tenant,b.tenant)||compare(a.id,b.id)

function members(rows,width){
  requireRule(Array.isArray(rows)&&rows.length>0,'EMPTY_SNAPSHOT')
  const index=new Map(),contracts=new Set()
  for(const {tenant,branch,contract,id,fee} of rows){
    validateRow({tenant,branch,contract,memberId:id,feeYen:fee},width)
    const key=numberKey(tenant,id)
    requireRule(!index.has(key)&&!contracts.has(contract),'DUPLICATE_IDENTITY')
    index.set(key,{tenant,branch,contract,id,fee})
    contracts.add(contract)
  }
  return {index,contracts}
}

export function dayPlan({day,generation,mode,legacy,current,mapping}){
  requireRule(typeof day==='string'&&/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(day)&&
    Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day,'BAD_DAY')
  requireRule(Number.isSafeInteger(generation)&&generation>0&&mode==='MODERN','NOT_ACTIVE')
  const {index:source,contracts}=members(legacy,8)
  const {index:next}=members(current,12)
  requireRule(Array.isArray(mapping)&&mapping.length===source.size,'MISSING_LINK')
  const map=new NumberMap(mapping.map(({tenant,old,id})=>({tenant,legacyId:old,memberId:id})))
  for(const {tenant,old,id} of mapping){
    const a=source.get(numberKey(tenant,old)),b=next.get(numberKey(tenant,id))
    requireRule(a&&b&&a.branch===b.branch&&a.contract===b.contract,'WRONG_OWNER')
  }
  const sums=new Map()
  const rows=[...next.values()].sort(sortRows).map(({tenant,branch,contract,id,fee})=>{
    const row={tenant,branch,contract,memberId:id,feeYen:fee}
    const old=map.lookupOld(row)??null
    const {state,record}=partnerRecord(row,map)
    const totals=sums.get(tenant)??{tenant,ready:0,held:0,yen:0}
    if(old===null){
      requireRule(!contracts.has(contract)&&state==='HOLD'&&record===undefined,'NOT_NEW')
      totals.held++
    }else{
      requireRule(state==='READY'&&/^[0-9]{18}$/.test(record)&&record.slice(0,8)===old&&
        Number(record.slice(8))===fee,'BAD_LINE')
      totals.ready++
      totals.yen+=fee
      requireRule(Number.isSafeInteger(totals.yen),'TOTAL_OVERFLOW')
    }
    sums.set(tenant,totals)
    return {tenant,branch,contract,id,old,fee,payload:record??null,state}
  })
  const legacyHash=hash([...source.values()].sort(sortRows))
  return {day,generation,rows,totals:[...sums.values()],legacyHash}
}

// Derive comparison data independently. A missing row set cannot be detected
// from the mutable source alone. The caller must retain a separately fixed plan.
export function compareDay(live,reference){
  const plan=dayPlan(live)
  requireRule(equal(plan,reference),'SCHEDULE_DIFF')
  return plan
}

export function packets(plan){
  const batches=new Map()
  const digest=hash(plan)
  for(const row of plan.rows){
    if(row.state==='HOLD')continue
    const {tenant}=row
    const packet=batches.get(tenant)??{tenant,day:plan.day,generation:plan.generation,digest,lines:[]}
    packet.lines.push(row.payload)
    batches.set(tenant,packet)
  }
  return batches
}

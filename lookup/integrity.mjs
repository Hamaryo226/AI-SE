// Local rehearsal only. Require a complete snapshot in the caller's custody.
// No records or transport instructions leave this check.
import {NumberMap,partnerRecord,validateRow} from '../lab/model.mjs'
import {fixture,withTables} from './bridge.mjs'

const key=(tenant,id)=>tenant+'/'+id
const normalize=({id,fee,...row})=>({...row,memberId:id,feeYen:fee})
const asMap=rows=>new NumberMap(rows.map(({tenant,old,id})=>({tenant,legacyId:old,memberId:id})))

function index(rows,width){
  if(!Array.isArray(rows)||!rows.length)throw Error('EMPTY_SOURCE')
  const index=new Map(),contracts=new Set()
  for(const item of rows){
    const row=normalize(item)
    validateRow(row,width)
    const id=key(row.tenant,row.memberId)
    if(index.has(id)||contracts.has(row.contract))throw Error('DUPLICATE_IDENTITY')
    contracts.add(row.contract)
    index.set(id,row)
  }
  return index
}

// The initial migration check has different rules: see lab/db/operations.sql.
// Here the existing contract and branch must still identify a single owner.
// A changed fee is tallied separately. It is not proof of an identity change.
export function screenBatch({legacy,current,mapping}){
  const old=index(legacy,8),next=index(current,12)
  const map=asMap(mapping)
  let conflicts=0,feeChanges=0,unmapped=0
  for(const row of old.values()){
    if(!map.lookupNew(row.tenant,row.memberId))conflicts++
  }
  for(const {tenant,old:before,id} of mapping){
    const a=old.get(key(tenant,before)),b=next.get(key(tenant,id))
    if(!a||!b||a.branch!==b.branch||a.contract!==b.contract)conflicts++
    else if(a.feeYen!==b.feeYen)feeChanges++
  }
  for(const row of next.values())if(!map.lookupOld(row))unmapped++
  return {conflicts,feeChanges,unmapped,decision:conflicts?'stop':'review',authorization:'none'}
}

export function swap(){
  const data=fixture()
  const old='00001234'
  const rows=data.mapping.filter(m=>m.tenant==='A')
  const a=rows.find(m=>m.old===old),b=rows.find(m=>m.old==='12340000')
  for(const row of [...data.current,...data.legacy])if(row.contract==='K0005')row.fee=1005
  const original=structuredClone(data)
  ;[a.id,b.id]=[b.id,a.id]
  function observe(input){
    const role={tenant:'A',branch:'01',role:'reader'}
    const lookup=withTables(input,run=>run(role,JSON.stringify({mode:'legacy',number:old})))
    const map=asMap(input.mapping)
    const pair=input.current.filter(r=>['K0001','K0005'].includes(r.contract))
    const lines=pair.map(row=>({contract:row.contract,...partnerRecord(normalize(row),map)}))
    return {lookup,lines,inspection:screenBatch(input)}
  }
  return {before:observe(original),after:observe(data)}
}
if(import.meta.main)console.log(JSON.stringify(swap(),null,2))

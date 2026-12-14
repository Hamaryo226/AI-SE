import {readFileSync} from 'node:fs'
import {digest,parseJson} from '../src/policy.mjs'
import {requireRule} from './day.mjs'

function pinned(file,expected){
  const bytes=readFileSync(new URL(file,import.meta.url))
  requireRule(digest(bytes)===expected,'INPUT_REVISION')
  return parseJson(bytes)
}

export function live(){
  const {legacy,current,mapping}=pinned('../lookup/cases.json','24237542bee90a5ca5ba89b97143e7d636d8c3096ec3833eac27710d640336ca')
  return {day:'2026-12-14',generation:3,mode:'MODERN',legacy,current,mapping}
}

export function expected(){
  const {day,generation,rows,totals}=pinned('oracle.json','a01d567ade3ac08440f18c1560c5792faa51ca26d96626e60fd7cab7028a8852')
  return {day,generation,rows,totals,legacyHash:'226ce691f508ef1373a47d2b19bbe4477aa3e9fbadf637c6ba1813ce5caeb225'}
}
export const faults=parseJson(readFileSync(new URL('oracle.json',import.meta.url))).faults
export function alter(fault){
  const current=live()
  for(const {table,index,field,value} of fault.changes){
    requireRule(['legacy','current','mapping'].includes(table)&&Number.isInteger(index)&&
      Object.hasOwn(current[table][index],field),'BAD_FIXTURE')
    current[table][index][field]=value
  }
  return current
}

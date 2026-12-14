import assert from 'node:assert/strict'
import {report as previous} from '../qualification/report.mjs'
import {skills,skillIndex} from '../coverage/skills.mjs'
import {hash,summarize} from '../trials/common.mjs'
import {decide,deskRows} from '../src/portfolio.mjs'
import {ids,data,validateSources,staticChecks,versionChecks,proposal} from './documents.mjs'
import {lease,endurance} from './business.mjs'
import {factoryChecks} from './factory-checks.mjs'

const factory='ai-se-skill-factory'
export function itemReport(prior,versions,extra){
  const {name,bundle:earlier}=prior
  const {info,rows,changed}=staticChecks(prior)
  const desk=deskRows(name,data('../evidence/assurance-v9/desk'))
  // The first desk study predates the description revisions. Only use it to
  // identify the cases, then use the verified, description-matched ballots.
  rows.push(...desk.map(r=>{
    const old=prior.details.find(d=>d.id===r.id)
    assert.deepEqual(old.cases,r.cases)
    if(old.method==='説明文の独立再判定'){
      assert.equal(old.observations.length,10)
      return {...r,ok:old.ok,observations:old.observations,reason:old.reason,method:'改訂後の説明文に対する独立再判定原票の再照合'}
    }
    assert.equal(old.method,'同一説明文と原票の再照合')
    assert.equal(old.ok,r.ok)
    return {...r,method:'同一説明文・同一設問の机上原票再照合'}
  }))
  if(name===factory)rows.push(...extra)
  const fresh=new Map(rows.map(r=>[r.id,r]))
  assert.equal(fresh.size,rows.length)
  const details=prior.details.map(old=>{
    const {id,testId,check,pass,critical,requirement,owner,failure}=old
    let row=fresh.get(id)
    if(row){
      fresh.delete(id)
      for(const k of ['check','pass','critical'])if(Object.hasOwn(row,k))assert.equal(row[k],old[k])
      if(changed&&id==='H01'){
        const {ok,ballots}=versions[ids[name]]
        row={id,ok,method:'原文の版識別を別の2名で再審査',reason:ballots.map(b=>b.reason).join(' / '),
          masked:{ok:row.ok,reason:row.reason,explanations:row.explanations},ballots}
      }
    }else if(!changed&&/^[B-I]/.test(id)){
      row={id,ok:old.ok,method:'同一同梱物の文書原票再照合',reason:old.reason}
    }else{
      assert.ok(name===factory&&/^(N0[1-4]|O0[1-8])$/.test(id)&&old.ok===null,id)
      row={id,ok:null,method:'未検証',reason:old.reason}
    }
    return {testId,check,pass,critical,requirement,owner,failure,previous:old.ok,...row}
  })
  assert.equal(fresh.size,0)
  const summary=decide(details,prior.details.map(r=>r.id))
  return {name,earlier,bundle:info.bundleHash,changed,summary,details}
}

export function assemble(prior){
  validateSources()
  const versions=versionChecks(),business=lease(),series=endurance()
  const extra=[...business.rows,...series.rows,...factoryChecks().map(r=>({...r,method:'統合版作成ツール合成試験'}))]
  const ledger=prior.map(it=>itemReport(it,versions,extra))
  const rows=ledger.flatMap(r=>r.details)
  const unique=skills(ledger)
  assert.equal(new Set(unique.flatMap(r=>r.refs)).size,1600)
  assert.equal(unique.length,587)
  const proposals=['ai-se-migration',factory].map(name=>proposal(name,versions))
  const changes=rows.filter(r=>r.ok!==r.previous).map(({testId,previous,ok})=>({testId,previous,ok}))
  const summary={changed:ledger.filter(r=>r.changed).map(r=>r.name),total:summarize(rows),
    unique:summarize(unique),factory:ledger.find(r=>r.name===factory).summary,
    changes,remaining:rows.filter(r=>r.ok!==true).map(r=>r.testId),
    criticalOutstanding:rows.filter(r=>r.critical&&r.ok!==true).map(r=>r.testId),
    leaseExact:business.observations.filter(r=>r.exact).length,series:summarize(series.rows),
    proposals:proposals.map(p=>({name:p.name,H01:p.H01.ok})),ledgerHash:hash(ledger),
    adoption:false,publicationApproved:false,field:null,humanAcceptance:'未判定'}
  return {summary,ledger,business,series,proposals}
}
export async function report(){
  const {summary,ledger}=await previous()
  assert.deepEqual(summary,data('../qualification/evidence/results'))
  assert.equal(hash(ledger),summary.ledgerHash)
  assert.deepEqual(skillIndex(ledger),data('../coverage/evidence/skill-rows'))
  return assemble(ledger)
}
if(import.meta.main)console.log(JSON.stringify(await report()))


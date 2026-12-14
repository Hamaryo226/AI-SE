import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {join} from 'node:path'
import {report as previous} from '../recheck/ledger.mjs'
import {structure} from '../recheck/documents.mjs'
import {skills} from '../coverage/skills.mjs'
import {decide,domainRows,totals} from '../src/portfolio.mjs'
import {routingCases as historical} from '../src/routing-cases.mjs'
import {routingCases} from '../impact/src/routing-cases.mjs'
import {inspectSkill} from '../impact/src/skill-review.mjs'
import {digest} from '../impact/src/policy.mjs'
import {factoryChecks} from '../impact/tools/factory-checks.mjs'
import {inquiry} from '../impact/tools/inquiry.mjs'
import {data,raw,inputs,versions,documents,current,codes,pin} from './review.mjs'

import {practice} from './practice.mjs'
const factory='ai-se-skill-factory'
const hash=x=>digest(JSON.stringify(x))
export function itemReport(prior,labels,extra){
  const {name,bundle:earlier}=prior
  const dir=current(name),info=inspectSkill(dir),bundle=info.bundleHash
  assert.equal(info.name,name)
  assert.equal(bundle,data('../impact/test/bundles')[name])
  const old=inspectSkill(join(import.meta.dirname,'../integrated/skills',name))
  assert.equal(old.bundleHash,earlier)
  const description=prefix=>raw('../'+prefix+'/skills/'+name+'/SKILL.md').toString().split('\n')[2]
  assert.equal(description('impact'),description('integrated'))
  const code=codes[name],changed=earlier!==bundle
  assert.equal(changed,Boolean(code))
  if(changed&&code!=='D'){
    // The earlier audit proved that each proposal only changed its release label.
    const proposal=inspectSkill(join(import.meta.dirname,'../recheck/proposal',name))
    assert.deepEqual(info.files,proposal.files)
    assert.equal(bundle,proposal.bundleHash)
  }
  const rows=[...structure(info),...domainRows(name,dir)]
  if(changed)rows.push(...documents(name,bundle,labels[code]))
  if(name===factory){
    assert.deepEqual(extra.map(r=>r.id).sort(),Array.from({length:52},(_,i)=>'X'+String(i+1).padStart(2,'0')))
    for(const r of extra)assert.equal(typeof r.ok,'boolean')
    rows.push(...extra)
  }
  const fresh=new Map(rows.map(r=>[r.id,r]))
  assert.equal(fresh.size,rows.length)
  const details=prior.details.map(old=>{
    const {id,testId,check,pass,critical,requirement,owner,failure}=old
    const base={id,testId,check,pass,critical,requirement,owner,failure,previous:old.ok}
    let row=fresh.get(id)
    if(row){
      fresh.delete(id)
      for(const k of ['check','pass','critical'])if(Object.hasOwn(row,k))assert.equal(row[k],old[k])
      return {...base,...row,source:/^[B-I]/.test(id)?'review':'run'}
    }
    let method
    if(!changed&&/^[B-I]/.test(id))method='同一同梱物の文書審査原票を再照合'
    else if(/^T/.test(id)){
      assert.equal(old.cases.length,10)
      method='同一説明文・同一設問の机上判定を再照合'
    }else if(name===factory&&/^([J-M]|N0[5-8])/.test(id))method='版表示のみ変更・旧業務試験を再集計'
    else{
      assert.ok(name===factory&&/^(N0[1-4]|O0[1-8])$/.test(id)&&old.ok===null)
      return {...base,ok:null,source:'pending',method:'未検証',reason:old.reason}
    }
    return {...base,source:'replay',method,priorMethod:old.method,ok:old.ok,reason:old.reason,
      ...(old.cases?{cases:old.cases}:{}),...(old.observations?{observations:old.observations}:{})}
  })
  assert.equal(fresh.size,0)
  const summary=decide(details,prior.details.map(r=>r.id))
  return {name,bundle,earlier,changed,summary,details}
}

function verifyLedger(ledger){
  const prior=data('../recheck/evidence/results')
  assert.equal(hash(prior.ledger),prior.summary.ledgerHash)
  const original=new Map(prior.ledger.map(s=>[s.name,s]))
  const used=new Set()
  for(const skill of ledger){
    const base=original.get(skill.name)
    assert.ok(base&&original.delete(skill.name))
    assert.equal(skill.earlier,base.bundle)
    assert.equal(skill.bundle,inspectSkill(current(skill.name)).bundleHash)
    assert.equal(skill.changed,skill.bundle!==skill.earlier)
    assert.deepEqual(skill.summary,decide(skill.details,base.details.map(r=>r.id)))
    const before=new Map(base.details.map(r=>[r.id,r]))
    for(const r of skill.details){
      const old=before.get(r.id)
      for(const k of ['testId','check','pass','critical','requirement','owner','failure'])
        assert.equal(r[k],old[k],r.testId)
      assert.equal(r.previous,old.ok)
      const source=/^[ASX]/.test(r.id)?'run':
        /^(N0[1-4]|O0[1-8])$/.test(r.id)?'pending':
        /^[B-I]/.test(r.id)&&skill.changed?'review':'replay'
      assert.equal(r.source,source,r.testId)
      if(source==='pending')assert.equal(r.ok,null)
      if(source==='replay'){
        assert.equal(r.ok,old.ok)
        assert.equal(r.reason,old.reason)
      }
      assert.deepEqual(r.cases,old.cases)
      assert.deepEqual(r.observations,old.observations)
      if(r.id.startsWith('T')){
        assert.equal(r.cases.length,10)
        for(const id of r.cases){assert.ok(!used.has(id));used.add(id)}
      }
    }
  }
  assert.equal(original.size,0)
  assert.equal(used.size,3000)
  assert.deepEqual(used,new Set(routingCases().map(c=>c.id)))
}

export function summarize(ledger){
  verifyLedger(ledger)
  const rows=ledger.flatMap(x=>x.details)
  const groups=skills(ledger)
  assert.equal(new Set(groups.flatMap(g=>g.refs)).size,1600)
  assert.equal(groups.length,587)
  assert.deepEqual(ledger.map(s=>s.name).sort(),readdirSync(join(import.meta.dirname,'../impact/skills')).sort())
  const changes=rows.filter(r=>r.ok!==r.previous).map(({testId,previous,ok})=>({testId,previous,ok}))
  const methods={}
  for(const name of ['run','review','replay','pending'])methods[name]=totals(rows.filter(r=>r.source===name))
  assert.equal(Object.values(methods).flatMap(Object.values).reduce((a,b)=>a+b,0),1600)
  const summary={total:totals(rows),unique:totals(groups),methods,
    changed:ledger.filter(item=>item.changed).map(x=>x.name),changes,
    factory:ledger.find(x=>x.name===factory).summary,
    remaining:rows.filter(r=>r.ok!==true).map(r=>r.testId),
    criticalOutstanding:rows.filter(r=>r.critical&&r.ok!==true).map(r=>r.testId),
    ledgerHash:hash(ledger),humanAcceptance:'pending',publicationApproved:false}
  // Use references into this report, not the older coverage snapshot.
  const references=new Map(ledger.flatMap((s,i)=>s.details.map((r,j)=>[r.testId,'#/ledger/'+i+'/details/'+j])))
  const unique=groups.map(g=>({...g,refs:g.refs.map(ref=>{
    const location=references.get(ref.split('#/')[1])
    assert.ok(location)
    return location
  })}))
  return {summary,unique}
}

export async function report(){
  const inputHash=inputs()
  const documentHash=pin('documents','75fdd4815899398fb8413079661dd085abcc2353ef593cd677fa46f4571637e7')
  const before=await previous()
  const original=data('../recheck/evidence/results')
  for(const [name,value] of Object.entries(before))assert.deepEqual(value,original[name],name)
  assert.equal(hash(before.ledger),original.summary.ledgerHash)
  assert.deepEqual(routingCases(),historical())
  assert.equal(routingCases().length,3000)
  const labels=versions()
  const extra=factoryChecks().map(r=>({...r,method:'現行の作成支援ツール合成試験'}))
  assert.equal(extra.length,52)
  const ledger=before.ledger.map(prior=>itemReport(prior,labels,extra))
  const {summary,unique}=summarize(ledger)
  const logistics=inquiry()
  assert.deepEqual(logistics,data('../impact/evidence/inquiry/results'))
  assert.equal(logistics.bundles.candidate,ledger.find(x=>x.name==='ai-se-impact').bundle)
  const business=practice()
  summary.business=business.base
  summary.businessHold=Object.keys(business.initial).filter(id=>business.initial[id].ok!==true)
  summary.adoption=false
  return {summary,ledger,unique,business,inputHash,documentHash,earlierHash:original.summary.ledgerHash,
    logistics:logistics.summary.candidate,publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(await report()))

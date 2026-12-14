import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {join} from 'node:path'
import {report as priorReport} from '../appraisal/ledger.mjs'
import {structure} from '../recheck/documents.mjs'
import {skills} from '../coverage/skills.mjs'
import {decide,domainRows,totals} from '../src/portfolio.mjs'
import {routingCases as former} from '../impact/src/routing-cases.mjs'
import {routingCases} from '../harbor/src/routing-cases.mjs'
import {inspectSkill} from '../harbor/src/skill-review.mjs'
import {digest} from '../harbor/src/policy.mjs'
import {factoryChecks} from '../harbor/tools/factory-checks.mjs'
import {results as migration} from '../harbor/tools/quay.mjs'
import {data,raw,inputs,versions,documents,current,codes} from './review.mjs'
import {lease} from './lease.mjs'
import {labels} from './labels.mjs'
import {preflight} from './preflight.mjs'
import {compareCandidate} from './comparison.mjs'

const factory='ai-se-skill-factory'
const hash=x=>digest(JSON.stringify(x))
const ids=(letter,n)=>Array.from({length:n},(_,i)=>letter+String(i+1).padStart(2,'0'))
const taskIds=[...'JKLM'].flatMap(letter=>ids(letter,8))

function checkRows(rows,keys){
  assert.deepEqual(rows.map(r=>r.id).sort(),keys)
  for(const row of rows)assert.ok([false,true,null].includes(row.ok))
}

export function evaluate(prior,labels,extra,practice){
  const {name,bundle:earlier}=prior
  const dir=current(name),info=inspectSkill(dir),bundle=info.bundleHash
  assert.equal(info.name,name)
  const oldDir=join(import.meta.dirname,'../impact/skills',name)
  assert.equal(inspectSkill(oldDir).bundleHash,earlier)
  assert.equal(bundle,data('../harbor/test/bundles')[name])
  const description=prefix=>raw('../'+prefix+'/skills/'+name+'/SKILL.md').toString().split('\n')[2]
  assert.equal(description('impact'),description('harbor'))
  const code=codes[name],changed=bundle!==earlier
  assert.equal(changed,code==='M')
  const rows=[...structure(info),...domainRows(name,dir)]
  if(code)rows.push(...documents(name,bundle,labels[code]))
  if(name===factory){
    checkRows(extra,ids('X',52))
    checkRows(practice,taskIds)
    rows.push(...extra,...practice)
  }
  const fresh=new Map(rows.map(r=>[r.id,r]))
  assert.equal(fresh.size,rows.length)
  const details=prior.details.map(old=>{
    const {id,testId,check,pass,critical,requirement,owner,failure}=old
    const meta={id,testId,check,pass,critical,requirement,owner,failure,previous:old.ok}
    const row=fresh.get(id)
    if(row){
      fresh.delete(id)
      for(const k of ['check','pass','critical'])if(Object.hasOwn(row,k))assert.equal(row[k],old[k],testId)
      const source=/^[B-I]/.test(id)?'review':/^[J-M]/.test(id)?'business':'run'
      return {...meta,...row,source}
    }
    if(/^(N0[1-4]|O0[1-8])$/.test(id)){
      assert.ok(name===factory&&old.ok===null)
      return {...meta,ok:null,reason:old.reason,method:'未検証',source:'pending'}
    }
    const method=/^[B-I]/.test(id)&&!code?'同一同梱物の文書原票を再照合':
      id.startsWith('T')?'同じ説明文・設問の机上判定を再照合':
      name===factory&&/^N0[5-8]$/.test(id)?'同一手順の継続試験を再集計':null
    assert.ok(method,testId)
    if(id.startsWith('T'))assert.equal(old.cases.length,10)
    return {...old,...meta,method,source:'replay',priorMethod:old.method}
  })
  assert.equal(fresh.size,0)
  const summary=decide(details,prior.details.map(r=>r.id))
  return {name,earlier,bundle,changed,summary,details}
}

export function build(){
  inputs()
  assert.deepEqual(routingCases(),former())
  assert.equal(routingCases().length,3000)
  const old=data('../appraisal/evidence/results')
  assert.equal(hash(old.ledger),old.summary.ledgerHash)
  const exercise=lease()
  const docs=versions()
  const extra=factoryChecks().map(r=>({...r,method:'作成支援ツールの合成試験'}))
  const ledger=old.ledger.map(r=>evaluate(r,docs,extra,exercise.rows))
  return {ledger,exercise}
}

// Recreate from the pinned inputs and ballots before aggregating.
// Recomputing totals alone cannot detect a swapped observation.
export function summarize(ledger){
  const {ledger:expected}=build()
  assert.ok(hash(expected)===hash(ledger),'判定と原票が一致しません')
  const rows=ledger.flatMap(x=>x.details)
  const groups=skills(ledger)
  assert.equal(groups.length,587)
  assert.equal(rows.length,1600)
  const cases=rows.flatMap(r=>r.cases??[])
  assert.equal(cases.length,3000)
  assert.deepEqual(new Set(cases),new Set(routingCases().map(c=>c.id)))
  assert.deepEqual(ledger.map(s=>s.name).sort(),readdirSync(join(import.meta.dirname,'../harbor/skills')).sort())
  const sourceNames=['run','review','business','replay','pending']
  const methods=Object.fromEntries(sourceNames.map(s=>[s,totals(rows.filter(r=>r.source===s))]))
  assert.deepEqual(Object.values(methods).map(c=>c.pass+c.fail+c.pending),[292,128,32,1136,12])
  const lookup=new Map(ledger.flatMap((s,i)=>s.details.map((r,j)=>[r.testId,'#/ledger/'+i+'/details/'+j])))
  const unique=groups.map(g=>({...g,refs:g.refs.map(ref=>{
    const location=lookup.get(ref.split('#/')[1])
    assert.ok(location)
    return location
  })}))
  const refs=unique.flatMap(g=>g.refs)
  assert.equal(refs.length,1600)
  assert.equal(new Set(refs).size,1600)
  const changes=rows.filter(r=>r.ok!==r.previous).map(({testId,previous,ok})=>({testId,previous,ok}))
  const summary={total:totals(rows),unique:totals(groups),methods,
    changed:ledger.filter(s=>s.changed).map(s=>s.name),changes,
    factory:ledger.find(s=>s.name===factory).summary,
    remaining:rows.filter(r=>r.ok!==true).map(r=>r.testId),
    criticalOutstanding:rows.filter(r=>r.critical&&r.ok!==true).map(r=>r.testId),
    ledgerHash:hash(ledger),humanAcceptance:'pending',publicationApproved:false}
  return {summary,unique}
}
export async function report(){
  const saved=data('../appraisal/evidence/results')
  const replay=await priorReport()
  for(const [k,v] of Object.entries(replay))assert.ok(hash(saved[k])===hash(v),'旧審査の再計算不一致 '+k)
  const {ledger,exercise}=build()
  const {summary,unique}=summarize(ledger)
  const gate=preflight()
  assert.ok(gate.ok&&gate.office.state==='未測定'&&gate.field.state==='未測定')
  const current=migration()
  assert.deepEqual(current,data('../harbor/evidence/quay/results'))
  assert.equal(current.bundles['0.16.25'],ledger.find(x=>x.name==='ai-se-migration').bundle)
  const authoring=labels()
  const comparison=compareCandidate(exercise)
  const exact=comparison.before.exact
  const notice='作成した3本を別の担当が使い、全4条件の分類と書式が一致したのは'+exact+
    '本。未統合の改訂案では同じ課題で'+comparison.after.exact+'本。改訂案は台帳の集計外。'+
    '移行は保存回答を再集計し、現行版は51件中'+current.final.counts.P+'件合格。'
  return {summary,ledger,unique,business:{notice,exercise,migration:current.final},comparison,authoring,gate,
    earlierHash:saved.summary.ledgerHash,publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(await report()))

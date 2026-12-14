import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {join} from 'node:path'
import {report as priorReport} from '../reassess/ledger.mjs'
import {structure} from '../recheck/documents.mjs'
import {skills} from '../coverage/skills.mjs'
import {decide,domainRows,totals} from '../src/portfolio.mjs'
import {routingCases as former} from '../harbor/src/routing-cases.mjs'
import {routingCases} from '../summit/src/routing-cases.mjs'
import {inspectSkill} from '../summit/src/skill-review.mjs'
import {digest} from '../summit/src/policy.mjs'
import {factoryChecks} from '../summit/tools/factory-checks.mjs'
import {results as migration} from '../summit/tools/quay.mjs'
import {data,raw,inputs,versions,documents,current,codes} from './review.mjs'
import {lease} from './lease.mjs'
import {labels} from './labels.mjs'
import {endurance} from './continuity.mjs'
import {examples} from './priority.mjs'
import {report as allocation} from '../allocation/scoring.mjs'
import {reconcile} from '../summit/tools/priority.mjs'
import {report as field} from '../summit/tools/field-coverage.mjs'
import {report as office} from '../summit/office/field-review.mjs'
import {traceDesk} from './desk.mjs'
import {pin} from './review.mjs'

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
  const oldDir=join(import.meta.dirname,'../harbor/skills',name)
  assert.equal(inspectSkill(oldDir).bundleHash,earlier)
  assert.equal(bundle,data('../summit/test/bundles')[name])
  const description=prefix=>raw('../'+prefix+'/skills/'+name+'/SKILL.md').toString().split('\n')[2]
  assert.equal(description('harbor'),description('summit'))
  const code=codes[name],changed=bundle!==earlier
  assert.equal(changed,code==='F')
  const rows=[...structure(info),...domainRows(name,dir)]
  if(code)rows.push(...documents(name,bundle,labels[code]))
  if(name===factory){
    checkRows(extra,ids('X',52))
    checkRows(practice,[...taskIds,...ids('N',8).slice(4)])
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
      const source=/^[B-I]/.test(id)?'review':/^[J-M]/.test(id)?'business':/^N/.test(id)?'continuity':'run'
      return {...meta,...row,source}
    }
    if(/^(N0[1-4]|O0[1-8])$/.test(id)){
      assert.ok(name===factory&&old.ok===null)
      return {...meta,ok:null,reason:old.reason,method:'未検証',source:'pending'}
    }
    const method=/^[B-I]/.test(id)&&!code?'同一同梱物の文書原票を再照合':
      id.startsWith('T')?'同じ説明文・設問の机上判定を再照合':null
    assert.ok(method,testId)
    const desk=id.startsWith('T')?traceDesk(name,old):{}
    return {...old,...meta,method,...desk,source:'replay',priorMethod:old.method}
  })
  assert.equal(fresh.size,0)
  const summary=decide(details,prior.details.map(r=>r.id))
  return {name,earlier,bundle,changed,summary,details}
}

export function build(){
  inputs()
  assert.deepEqual(routingCases(),former())
  assert.equal(routingCases().length,3000)
  const old=data('../reassess/evidence/results')
  assert.equal(hash(old.ledger),old.summary.ledgerHash)
  const exercise=lease()
  const series=endurance()
  const docs=versions()
  const extra=factoryChecks().map(r=>({...r,method:'作成支援ツールの合成試験'}))
  const ledger=old.ledger.map(r=>evaluate(r,docs,extra,[...exercise.rows,...series.rows]))
  // Keep the original rubric for comparison and expose the stricter release criteria.
  const groups=skills(ledger)
  for(const row of ledger.find(s=>s.name===factory).details.filter(r=>/^O0[78]$/.test(r.id))){
    const group=groups.find(g=>g.id==='SK-'+factory+'-'+row.id)
    assert.equal(group.appliesTo.length,15)
    row.releaseCriterion=group.expected+'。'+group.scope
  }
  return {ledger,exercise,series}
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
  for(const item of ledger){
    const observations=item.details.flatMap(d=>d.observations??[])
    assert.equal(new Set(observations.map(o=>o.index)).size,200)
  }
  const cases=rows.flatMap(r=>r.cases??[])
  assert.equal(cases.length,3000)
  assert.deepEqual(new Set(cases),new Set(routingCases().map(c=>c.id)))
  assert.deepEqual(ledger.map(s=>s.name).sort(),readdirSync(join(import.meta.dirname,'../summit/skills')).sort())
  const sourceNames=['run','review','business','continuity','replay','pending']
  const methods=Object.fromEntries(sourceNames.map(s=>[s,totals(rows.filter(r=>r.source===s))]))
  assert.deepEqual(Object.values(methods).map(c=>c.pass+c.fail+c.pending),[292,64,32,4,1196,12])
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
  const records=pin('observations','99cf6f5a3d06a32be61b0510c8c01f9908bea46e9f6f94919ce35fef71865f41')
  const saved=data('../reassess/evidence/results')
  const replay=await priorReport()
  for(const [k,v] of Object.entries(replay))assert.equal(hash(saved[k]),hash(v),'旧審査の再計算不一致 '+k)
  const {ledger,exercise,series}=build()
  const {summary,unique}=summarize(ledger)
  const gate={field:field(),office:office()}
  for(const [k,v] of Object.entries(gate)){
    assert.deepEqual(v,data('../summit/evidence/'+k))
    assert.equal(v.readyForReview,false)
  }
  const supplemental=allocation()
  const record=data('../allocation/results')
  for(const [k,v] of Object.entries(supplemental))assert.equal(hash(record[k]),hash(v),k)
  const studies=reconcile(join(import.meta.dirname,'..'))
  assert.deepEqual(studies,data('../summit/evidence/priority/studies'))
  assert.equal(studies.candidate,digest(raw('inputs/guide.md')))
  const current=migration()
  assert.deepEqual(current,data('../summit/evidence/quay/results'))
  assert.equal(current.bundles['0.16.25'],ledger.find(x=>x.name==='ai-se-migration').bundle)
  const authoring=labels()
  const exact=exercise.observations.filter(r=>r.classification).length
  const notice='新たに作成した3本のうち、交換受付の全4条件で分類・書式が正しいものは'+exact+
    '本。継続試験は3系列、各20回の逐次回答と別担当による再開を実施。展示会と移行は保存原票の再照合で、台帳には加算しません。'
  return {summary,ledger,unique,business:{notice,exercise,series,diagnostics:examples('lease')},
    authoring,gate,records,studies,allocation:supplemental.summary,migration:current.final,
    earlierHash:saved.summary.ledgerHash,publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(await report()))

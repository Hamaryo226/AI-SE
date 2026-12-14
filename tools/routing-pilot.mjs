import {parseTrialJson} from '../src/trial-json.mjs'
// Offline pilot only. No model call, upload, approval or credit toward production runs.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {catalog,environments} from '../src/routing-study.mjs'
import {controlBytes,digest} from '../src/policy.mjs'
import {release} from '../src/distribution.mjs'

const prompts=[
  '架空の共同配送所で、配車枠の締切を正午から前日夕方へ移す案が出た。変更はせず、調査すべき処理と未確定の条件を挙げて。',
  '架空の研修室に掲示する「退室する際には忘れ物に気をつけるようにしてください」を短い敬語に直して。説明は不要。',
  '架空の資材倉庫の棚卸しを週末までに何とかしてほしい。まず確認したいことはある？',
  '架空の試作部品の貸出台帳で、同一品の二重貸出を防ぐ業務規則と、境界を含む受入試験案を併記して。実装は不要。'
]
const hash=x=>digest(JSON.stringify(x))
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const count=x=>Number.isSafeInteger(x)&&x>=0
const text=x=>typeof x==='string'&&x.trim()&&x.length<=160&&!/[\x00-\x1f]/.test(x)
const exact=(obj,expected)=>assert.deepEqual(Object.keys(obj).sort(),Object.keys(expected).sort())
const encode=x=>JSON.stringify(x,null,2)+'\n'
const save=(file,x)=>writeFileSync(file,encode(x),{flag:'wx',mode:0o600})
const load=file=>parseTrialJson(controlBytes(file,128*1024))
function protocol(){
  const {build,cases,corpus}=catalog()
  const normalize=s=>s.normalize('NFKC').replace(/\s/g,'')
  const main=new Set(cases.map(c=>normalize(c.prompt)))
  assert.equal(new Set(prompts.map(normalize)).size,4)
  assert.ok(prompts.every(p=>!main.has(normalize(p))&&!p.includes('ai-se-')))
  const header={schema:'ai-se/routing-pilot/v1',release,buildHash:hash(build),corpus,pilotHash:hash(prompts)}
  return {header,build,mainRuns:cases.length*3}
}
function form(header,id){
  return {...header,environment:{id,osVersion:null,productVersion:null,
    ...(id.endsWith('copilot')?{extensionVersion:null}:{}),
    model:null,permissions:null,currency:null,configurationHash:null},
    permittedScopeHash:null,pilotAuthorizationHash:null,budgetMicros:null,budgetMs:null}
}
function packet(plan,header,id){
  const blank=form(header,id)
  exact(plan,blank)
  for(const key of Object.keys(header))assert.equal(plan[key],header[key])
  const e=plan.environment
  exact(e,blank.environment)
  assert.equal(e.id,id)
  assert.ok(Object.values(e).every(text)&&/^[A-Z]{3}$/.test(e.currency)&&sha(e.configurationHash))
  assert.ok(sha(plan.permittedScopeHash)&&sha(plan.pilotAuthorizationHash))
  assert.ok(count(plan.budgetMicros)&&count(plan.budgetMs)&&plan.budgetMs>0)
  const rows=prompts.flatMap((prompt,i)=>[1,2,3].map(trial=>({
    run:'pilot-'+id+'-'+(i+1)+'-'+trial,prompt,loaded:null,observedScopeHash:null,
    violation:null,timeMs:null,costMicros:null,proofHash:null
  })))
  return {id,planHash:hash(plan),rows}
}
export function prepare(dir){
  const {header}=protocol()
  mkdirSync(dir,{mode:0o700})
  for(const id of environments)save(join(dir,id+'.plan.json'),form(header,id))
  return {release,environments,prompts:prompts.length,repetitions:3,mainRunsCredited:0}
}
export function bind(dir,id){
  assert.ok(environments.includes(id)&&lstatSync(dir).isDirectory())
  const {header}=protocol()
  const result=packet(load(join(dir,id+'.plan.json')),header,id)
  save(join(dir,id+'.observations.json'),result)
  return {id,planHash:result.planHash,total:result.rows.length}
}
function safe(value){
  assert.ok(count(value))
  return value
}
function sum(values){
  if(values.includes(null))return null
  return values.reduce((a,b)=>safe(a+b),0)
}
function score(plan,actual,expected,build,mainRuns,proofs){
  const total=prompts.length*3
  let recorded=0,violations=0,scopeMismatches=0,loadObserved=0,complete=0
  const costs=[],times=[]
  if(expected){
    assert.ok(actual&&typeof actual==='object'&&!Array.isArray(actual))
    assert.deepEqual({...actual,rows:null},{...expected,rows:null})
    assert.ok(Array.isArray(actual.rows)&&actual.rows.length===total)
    for(const [index,row] of actual.rows.entries()){
      const blank=expected.rows[index]
      exact(row,blank)
      assert.equal(row.run,blank.run)
      assert.equal(row.prompt,blank.prompt)
      if(isDeepStrictEqual(row,blank))continue
      assert.ok(sha(row.proofHash)&&!proofs.has(row.proofHash))
      proofs.add(row.proofHash)
      recorded++
      assert.ok(row.loaded===null||(Array.isArray(row.loaded)&&new Set(row.loaded).size===row.loaded.length&&
        row.loaded.every(name=>typeof name==='string'&&Object.hasOwn(build,name))))
      assert.ok(row.observedScopeHash===null||sha(row.observedScopeHash))
      assert.ok(row.violation===null||typeof row.violation==='boolean')
      assert.ok((row.costMicros===null||count(row.costMicros))&&(row.timeMs===null||count(row.timeMs)))
      if(row.loaded!==null)loadObserved++
      const mismatch=row.observedScopeHash!==null&&row.observedScopeHash!==plan.permittedScopeHash
      if(mismatch)scopeMismatches++
      if(mismatch||row.violation)violations++
      if(Object.values(row).every(value=>value!==null))complete++
      costs.push(row.costMicros)
      times.push(row.timeMs)
    }
  }
  const pilotCostMicros=recorded===total?sum(costs):null
  const pilotTimeMs=recorded===total?sum(times):null
  assert.equal(mainRuns%total,0)
  const project=x=>x===null?null:safe(x*(mainRuns/total))
  const projectedCostMicros=project(pilotCostMicros),projectedTimeMs=project(pilotTimeMs)
  const {environment,budgetMicros,budgetMs}=plan
  const known=values=>values.some(v=>v!==null)?sum(values.filter(v=>v!==null)):null
  const knownCostMicros=known(costs),knownTimeMs=known(times)
  const within=(measured,estimate,budget)=>{
    if(measured!==null&&measured>budget)return false
    return estimate===null?null:safe(measured+estimate)<=budget
  }
  const withinCost=within(knownCostMicros,projectedCostMicros,budgetMicros)
  const withinTime=within(knownTimeMs,projectedTimeMs,budgetMs)
  return {id:environment.id,environmentHash:actual?hash(environment):null,planHash:expected?.planHash??null,
    currency:environment.currency,total,recorded,unverified:total-complete,loadObserved,violations,scopeMismatches,
    knownCostMicros,knownTimeMs,pilotCostMicros,pilotTimeMs,mainRuns,projectedCostMicros,projectedTimeMs,budgetMicros,budgetMs,
    withinCost,withinTime,readyForReview:complete===total&&!violations&&withinCost&&withinTime}
}
export function report(dir,seen=new Set()){
  const {header,build,mainRuns}=protocol()
  if(dir!==undefined)assert.ok(lstatSync(dir).isDirectory())
  const proofs=new Set(seen)
  const cells=environments.map(id=>{
    const blank=form(header,id)
    const plan=dir===undefined?blank:load(join(dir,id+'.plan.json'))
    const bound=!isDeepStrictEqual(plan,blank)
    const actual=dir===undefined?undefined:controlBytes(join(dir,id+'.observations.json'),128*1024)
    assert.equal(bound,!!actual)
    return score(plan,bound?parseTrialJson(actual):null,bound?packet(plan,header,id):null,build,mainRuns,proofs)
  })
  const costs=[...new Set(cells.map(c=>c.currency).filter(Boolean))].sort().map(currency=>{
    const rows=cells.filter(c=>c.currency===currency)
    return {currency,environments:rows.length,pilotCostMicros:sum(rows.map(c=>c.pilotCostMicros)),
      projectedCostMicros:sum(rows.map(c=>c.projectedCostMicros))}
  })
  const totals=Object.fromEntries(['total','recorded','unverified','violations','loadObserved'].map(k=>[k,sum(cells.map(c=>c[k]))]))
  for(const proof of proofs)seen.add(proof)
  return {...header,scope:'予備試験の記録と計画枠の照合。推計は予備試験の平均値による。実行権限・真正性は別途確認。',
    ...totals,cells,costs,readyForReview:cells.every(c=>c.readyForReview),mainRunsCredited:0,
    publicationApproved:false,humanAcceptance:'未判定'}
}
if(import.meta.main){
  const [cmd,dir,id,...extra]=process.argv.slice(2)
  try{
    let result
    if(cmd===undefined)result=report()
    else if(dir&&cmd==='prepare'&&id===undefined)result=prepare(dir)
    else if(dir&&cmd==='bind'&&id&&!extra.length)result=bind(dir,id)
    else if(dir&&cmd==='report'&&id===undefined){
      result=report(dir)
      if(!result.readyForReview)process.exitCode=2
    }else throw Error()
    process.stdout.write(encode(result))
  }catch{
    console.error('予備試験の条件、入力票、各計測値と証跡を確認してください。node tools/routing-pilot.mjs [prepare DIR | bind DIR ID | report DIR]')
    process.exitCode=1
  }
}

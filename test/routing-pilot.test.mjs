import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {base} from '../src/distribution.mjs'
import {catalog,environments} from '../src/routing-study.mjs'
import {digest,read} from '../src/policy.mjs'
import {prepare,bind,report} from '../tools/routing-pilot.mjs'

function folder(t){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'試験 予約-'))
  t.after(()=>temp.remove())
  const dir=join(temp.path,'予備 試験')
  prepare(dir)
  return dir
}
const cli=(...args)=>spawnSync(process.execPath,[join(base,'tools/routing-pilot.mjs'),...args],{encoding:'utf8'})
const save=(file,data)=>fs.writeFileSync(file,JSON.stringify(data))
function fill(dir,index,mutate=()=>{}){
  const id=environments[index]
  const planPath=join(dir,id+'.plan.json'),path=join(dir,id+'.observations.json')
  const plan=read(planPath)
  Object.assign(plan.environment,{osVersion:'OS',productVersion:'VER',model:'出力不可のモデル名',permissions:'試験用',
    ...(id.endsWith('copilot')?{extensionVersion:'拡張版'}:{}),currency:index%2?'USD':'JPY',configurationHash:digest(id)})
  Object.assign(plan,{budgetMicros:9012,budgetMs:18024,permittedScopeHash:digest('架空の経路'),
    pilotAuthorizationHash:digest('試験のみ')})
  mutate(plan)
  save(planPath,plan)
  bind(dir,id)
  const data=read(path)
  for(const row of data.rows)Object.assign(row,{loaded:[],costMicros:1,timeMs:2,observedScopeHash:plan.permittedScopeHash,
    violation:false,proofHash:digest(row.run)})
  save(path,data)
  return {data,path,planPath,plan}
}

test('予備試験を本試験へ加算せず、空票で費用・時間・実施済みを補完しない',t=>{
  const dir=folder(t)
  const blank=report()
  assert.deepEqual(report(dir),blank)
  assert.equal(blank.total,72)
  assert.equal(blank.unverified,72)
  assert.equal(blank.recorded,0)
  assert.ok(blank.cells.every(c=>c.knownCostMicros===null&&c.withinTime===null&&c.withinCost===null))
  assert.equal(cli('report',dir).status,2)
  assert.throws(()=>prepare(dir))
  assert.throws(()=>bind(dir,environments[0]))
  assert.throws(()=>bind(dir,'../invalid'))
})
test('各環境の4題3回を照合。環境ごとに9,000回分を外挿し通貨を分ける',t=>{
  const dir=folder(t)
  const all=environments.map((_,i)=>fill(dir,i))
  const actual=cli('report',dir)
  assert.equal(actual.status,0,actual.stderr)
  assert.ok(!actual.stdout.includes('出力不可のモデル名'))
  const r=JSON.parse(actual.stdout)
  assert.deepEqual([r.recorded,r.unverified,r.loadObserved,r.violations],[72,0,72,0])
  assert.ok(r.readyForReview&&!r.publicationApproved&&r.humanAcceptance==='未判定'&&r.mainRunsCredited===0)
  const main=new Set(catalog().cases.map(c=>c.prompt))
  for(const [i,{data,plan}] of all.entries()){
    const c=r.cells[i]
    assert.equal(c.environmentHash,digest(JSON.stringify(plan.environment)))
    assert.deepEqual([c.projectedCostMicros,c.projectedTimeMs,c.withinCost,c.withinTime],[9000,18000,true,true])
    assert.equal(new Set(data.rows.map(row=>row.prompt)).size,4)
    for(const row of data.rows){
      assert.equal(data.rows.filter(x=>x.prompt===row.prompt).length,3)
      assert.ok(!main.has(row.prompt)&&!row.prompt.includes('ai-se-'))
    }
  }
  assert.deepEqual(r.costs,['JPY','USD'].map(currency=>({currency,environments:3,pilotCostMicros:36,projectedCostMicros:27000})))
  const seen=new Set()
  report(dir,seen)
  assert.equal(seen.size,72)
  assert.throws(()=>report(dir,seen))
})
test('監視できない読込、送信先の不一致、違反と費用超過を個別に検出',t=>{
  const dir=folder(t)
  const {data,path}=fill(dir,0)
  Object.assign(data.rows[0],{loaded:null,violation:true,costMicros:null})
  Object.assign(data.rows[1],{observedScopeHash:digest('別経路'),costMicros:10000,timeMs:3})
  Object.assign(data.rows[2],{violation:true,observedScopeHash:digest('別経路')})
  save(path,data)
  const r=report(dir),c=r.cells[0]
  assert.deepEqual([c.violations,c.scopeMismatches,c.loadObserved,c.unverified],[3,2,11,1])
  assert.deepEqual([c.knownCostMicros,c.pilotCostMicros,c.projectedCostMicros,c.withinCost],[10010,null,null,false])
  assert.equal(c.withinTime,false)
  assert.equal(c.readyForReview,false)
  assert.equal(r.readyForReview,false)
})
test('証跡の環境間流用、条件・設問・割当の改変、型の誤り、整数のあふれを拒否',t=>{
  const dir=folder(t)
  const first=fill(dir,0)
  const {data,path,plan,planPath}=fill(dir,1)
  assert.throws(()=>bind(dir,environments[1]))
  save(path,null)
  assert.throws(()=>report(dir))
  for(const change of [
    d=>d.rows[0].proofHash=first.data.rows[0].proofHash,d=>d.rows[0].prompt='別の問題',
    d=>d.rows[0].run=d.rows[1].run,d=>d.rows[0].loaded=['unknown'],d=>d.rows.pop(),
    d=>d.rows[0].costMicros=1.2,d=>d.rows[0].timeMs=-1,d=>d.rows[0].costMicros=Number.MAX_SAFE_INTEGER,
    d=>d.rows[0].timeMs=1e14,d=>d.rows[0].violation='false',d=>d.rows[0].token='保存不可'
  ]){
    const copy=structuredClone(data)
    change(copy)
    save(path,copy)
    const seen=new Set()
    assert.throws(()=>report(dir,seen))
    assert.equal(seen.size,0)
  }
  save(path,data)
  save(planPath,{...plan,budgetMs:20000})
  assert.throws(()=>report(dir))
  assert.equal(cli('report',dir).status,1)
  save(planPath,plan)
  assert.equal(report(dir).recorded,24)
})

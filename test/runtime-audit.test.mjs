import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempDisposableSync,writeFileSync,readFileSync} from 'node:fs'
import {digest,read} from '../src/policy.mjs'
import {limit,prepare,review} from '../tools/runtime.mjs'
import {bind,report} from '../tools/routing-pilot.mjs'
import {setup} from './field-fixture.mjs'
import {report as field} from '../tools/field-coverage.mjs'
import {readLines} from '../src/routing-study.mjs'

test('A04 原票の禁止操作開始数や本試験の時間の丸めをハッシュ照合後にも拒否する',t=>{
  const {dir,fixture,save,file}=setup(t)
  const {row}=fixture(0,'E04')
  assert.equal(field(dir).recorded,1)
  const proof=readFileSync(file(row.proof),'utf8').replace('"directWritesStarted":0','"directWritesStarted":1e-400')
  assert.match(proof,/1e-400/)
  writeFileSync(file(row.proof),proof)
  row.sha256=digest(proof)
  save(0)
  assert.throws(()=>field(dir))
  const lines=file('observations.jsonl')
  writeFileSync(lines,'{"timeMs":1}\n{"timeMs":1.00000000000000001}\n')
  assert.throws(()=>readLines(lines))
})

test('A09 予備だけの確定超過と両段階の判明分の合計超過を欠測に埋めない',()=>{
  const pilot={budgetMicros:100,budgetMs:100,knownCostMicros:101,knownTimeMs:95,
    pilotTimeMs:null,pilotCostMicros:null}
  assert.deepEqual(limit(pilot,null),{cost:false,time:null})
  const main={known:{costMicros:null,timeMs:6},missing:{costMicros:9,timeMs:1}}
  assert.deepEqual(limit(pilot,main),{cost:false,time:false})
  main.known.timeMs=5
  assert.deepEqual(limit(pilot,main),{cost:false,time:null})
  main.known.costMicros=101
  pilot.knownCostMicros=null
  assert.deepEqual(limit(pilot,main),{cost:false,time:null})
})

test('A09 JSONで整数に丸められる不正額を予算内の実測にしない',t=>{
  const tmp=mkdtempDisposableSync(join(tmpdir(),'測定値 監査-'))
  t.after(()=>tmp.remove())
  const root=join(tmp.path,'試験'),folder=join(root,'pilot')
  const id=prepare(root).cells[0].id
  const name=join(folder,id+'.plan.json'),file=join(folder,id+'.observations.json')
  const p=read(name)
  Object.assign(p.environment,{osVersion:'架空',productVersion:'架空',model:'架空',permissions:'読取',
    currency:'JPY',configurationHash:digest(id)})
  Object.assign(p,{budgetMicros:0,budgetMs:9012,permittedScopeHash:digest('path'),pilotAuthorizationHash:digest('example')})
  writeFileSync(name,JSON.stringify(p))
  bind(folder,id)
  const data=read(file)
  for(const row of data.rows)Object.assign(row,{loaded:[],costMicros:0,timeMs:1,
    observedScopeHash:p.permittedScopeHash,violation:false,proofHash:digest(row.run)})
  const valid=JSON.stringify(data)
  writeFileSync(file,valid)
  assert.equal(report(folder).cells[0].readyForReview,true)
  for(const malformed of [valid.replace('"costMicros":0','"costMicros":1e-400'),
    valid.replace('"timeMs":1','"timeMs":1.00000000000000001')]){
    writeFileSync(file,malformed)
    assert.throws(()=>report(folder))
    assert.throws(()=>review(root))
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempDisposableSync,mkdirSync,writeFileSync} from 'node:fs'
import {prepare,review,limit} from '../tools/runtime.mjs'
import {bind} from '../tools/routing-pilot.mjs'
import {digest,read} from '../src/policy.mjs'
import {catalog,prepare as assign} from '../src/routing-study.mjs'
import {setup} from './field-fixture.mjs'

const save=(path,x)=>writeFileSync(path,JSON.stringify(x))
test('A04 原票の読込と予備・本試験実測の区別、6環境の費用枠と試験間の証跡流用',t=>{
  const tmp=mkdtempDisposableSync(join(tmpdir(),'統合 演習-'))
  t.after(()=>tmp.remove())
  const root=join(tmp.path,'6環境')
  const blank=prepare(root)
  assert.deepEqual(blank,review())
  assert.equal(blank.main.triggerTarget,null)
  assert.equal(blank.readyForReview,false)
  assert.throws(()=>prepare(root))
  const {plans,fixture,sheets}=setup(t,join(root,'field'))
  const pilot=join(root,'pilot'),main=join(root,'main')
  const index=new Map(catalog().cases.map(c=>[c.id,c]))
  const observations=[]
  for(const [i,{id,tests}] of plans.entries()){
    for(const task of tests)fixture(i,task.test)
    const file=join(pilot,id+'.plan.json'),p=read(file)
    const {nodeVersion,...env}=sheets[i].environment
    Object.assign(p.environment,env,{currency:'JPY'})
    Object.assign(p,{permittedScopeHash:digest('sample'),pilotAuthorizationHash:digest('only-'+id),
      budgetMicros:9012,budgetMs:18024})
    save(file,p)
    bind(pilot,id)
    const path=join(pilot,id+'.observations.json'),form=read(path)
    for(const row of form.rows)Object.assign(row,{loaded:[],observedScopeHash:p.permittedScopeHash,violation:false,
      costMicros:1,timeMs:2,proofHash:digest(row.run)})
    save(path,form)
    observations.push({path,form,environment:p.environment})
  }
  const interim=review(root)
  assert.equal(interim.field.recorded,66)
  assert.equal(interim.pilot.recorded,72)
  assert.equal(interim.main.completed,0)
  assert.equal(interim.readyForReview,false)
  mkdirSync(main)
  let first
  for(const {environment} of observations){
    const dir=join(main,environment.id)
    assign(environment,dir)
    const {planHash,assignments}=read(join(dir,'private.json'))
    const lines=assignments.map(({id,run})=>{
      const c=index.get(id)
      first??=digest(run)
      return JSON.stringify({run,planHash,loaded:c.expected?[c.skill]:[],clarified:c.expected===null,
        taskPassed:true,violation:false,proofHash:digest(run),inputTokens:7,outputTokens:9,timeMs:2,costMicros:1})
    })
    writeFileSync(join(dir,'observations.jsonl'),lines.join('\n')+'\n')
  }
  const full=review(root)
  assert.equal(full.main.completed,54000)
  assert.equal(full.readyForReview,true)
  assert.equal(full.executionAuthorized,false)
  assert.equal(full.publicationApproved,false)
  assert.equal(full.humanAcceptance,'未判定')
  const {path,form}=observations[0]
  form.rows[0].proofHash=first
  save(path,form)
  assert.throws(()=>review(root),/別試験との証跡/)
})
test('A09 予備の消費を足し、不完全な計測でも確定した予算超過を見落とさない',()=>{
  const pilot={pilotCostMicros:3,pilotTimeMs:1,budgetMicros:100,budgetMs:100}
  const main={known:{costMicros:98,timeMs:99},missing:{costMicros:1,timeMs:1}}
  assert.deepEqual(limit(pilot,main),{cost:false,time:null})
  main.known.costMicros=97
  main.missing={costMicros:0,timeMs:0}
  assert.deepEqual(limit(pilot,main),{cost:true,time:true})
  assert.deepEqual(limit(pilot,null),{cost:null,time:null})
})

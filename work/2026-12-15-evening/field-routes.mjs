import {mkdtempDisposableSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {candidate,digest} from './candidate.mjs'
using area=mkdtempDisposableSync(join(tmpdir(),'aise-field-'))
candidate(area.path)
const load=n=>import(pathToFileURL(join(area.path,n)))
const {report}=await load('tools/field-coverage.mjs')
const {setup}=await load('test/field-fixture.mjs')
const hash=b=>createHash('sha256').update(b).digest('hex')
const blank=join(import.meta.dirname,'preflight/g6/field')
const empty=report(blank)
assert.deepEqual(empty,JSON.parse(readFileSync(join(blank,'../field-empty.json'))))
const routes=[]
for(const os of ['macos','windows']){
  const env=['claude-cli','codex-cli','vscode-copilot'].map(product=>os+'-'+product)
  for(const from of env)for(const to of env)if(from!==to)routes.push(from+'>'+to)
}
assert.deepEqual(empty.handoffs.missing.toSorted(),routes.toSorted())
let cleanup
const {dir,plans,fixture,ids}=setup({after:fn=>cleanup=fn})
const totals={missingHash:0,hashMismatch:0,sameOperator:0,lostPending:0,notResumed:0,wrongRoute:0}
try{
  const observed=new Map()
  for(const [n,plan] of plans.entries()){
    assert.deepEqual(plan,JSON.parse(readFileSync(join(blank,ids[n]+'-coverage.json'))))
    for(const t of plan.tests){
      const record=fixture(n,t.test)
      if(t.test==='E07')observed.set(ids[n],record)
    }
  }
  const positive=report(dir)
  assert.equal(positive.readyForReview,true)
  assert.equal(positive.humanAcceptance,'未判定')
  for(const route of routes){
    const [from,to]=route.split('>')
    const rec=observed.get(to)
    const index=rec.data.handoffs.findIndex(r=>r.from===from&&r.to===to)
    assert.ok(index>=0)
    for(const [name,edit] of Object.entries({missingHash:{transferHash:null},hashMismatch:{transferHash:hash('synthetic '+route)},
      sameOperator:{operator:from},lostPending:{pendingPreserved:false},notResumed:{resumed:false},wrongRoute:{to:from}})){
      const handoffs=structuredClone(rec.data.handoffs)
      Object.assign(handoffs[index],edit)
      rec.write({handoffs})
      if(name==='wrongRoute')assert.throws(()=>report(dir),/実機票/)
      else{
        const check=report(dir)
        assert.equal(check.readyForReview,false)
        assert.equal(check.humanAcceptance,'未判定')
        assert.deepEqual(check.handoffs[name==='missingHash'?'missing':'failed'],[route])
      }
      totals[name]++
      rec.write()
    }
  }
  assert.deepEqual(report(dir),positive)
  console.log(JSON.stringify({candidate:digest,source:'synthetic',fieldCredit:0,routes,totals,restored:true,
    blank:{recorded:empty.recorded,routesMissing:empty.handoffs.missing.length,ready:empty.readyForReview}},null,2))
}finally{cleanup()}

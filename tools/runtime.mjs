import {parseTrialJson} from '../src/trial-json.mjs'
// Aggregate original packets only. This cannot authorize, launch or accept a run.
import assert from 'node:assert/strict'
import {lstatSync,mkdirSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {release} from '../src/distribution.mjs'
import {controlBytes,digest} from '../src/policy.mjs'
import {environments} from '../src/routing-study.mjs'
import {inspect} from './field.mjs'
import {prepare as fieldPrepare,report as fieldReview} from './field-coverage.mjs'
import {fieldCoverage} from './hook-coverage.mjs'
import {prepare as pilotPrepare,report as pilotReview} from './routing-pilot.mjs'
import {scoreMatrix} from './routing-matrix.mjs'

const pin=x=>digest(JSON.stringify(x))
const read=f=>parseTrialJson(controlBytes(f))
const cell=(review,id)=>review.cells.find(c=>c.id===id)
function directory(path){
  assert.ok(lstatSync(path).isDirectory())
  return path
}
// Pin the receipts, including the raw observations, across all passes.
function snapshot(path){
  const names=readdirSync(directory(path)).sort()
  assert.ok(names.length<=160)
  return pin(names.map(k=>[k,digest(controlBytes(join(path,k),4*1024*1024))]))
}
export function prepare(root){
  mkdirSync(root,{mode:0o700})
  fieldPrepare(join(root,'field'))
  pilotPrepare(join(root,'pilot'))
  return review(root)
}
function single(seen,key){
  assert.ok(!seen.has(key),'別試験の証跡の流用')
  seen.add(key)
}
export function limit(pilot,main){
  function within(known,observed,partial,cap,missing){
    if(cap==null)return null
    const used=observed??partial??0
    if(used>cap||(known??0)>cap-used)return false
    return missing||known==null||observed==null?null:true
  }
  return {cost:within(main?.known.costMicros,pilot.pilotCostMicros,pilot.knownCostMicros,pilot.budgetMicros,main?.missing.costMicros),
    time:within(main?.known.timeMs,pilot.pilotTimeMs,pilot.knownTimeMs,pilot.budgetMs,main?.missing.timeMs)}
}
export function review(root){
  const field=root&&join(directory(root),'field'),pilot=root&&join(root,'pilot')
  const before=root&&[snapshot(field),snapshot(pilot)]
  const sheets=root&&inspect(field).sheets
  const tests=fieldReview(field),hooks=fieldCoverage(field)
  const seen=new Set()
  if(sheets)for(const {evidence} of sheets.values())for(const bytes of evidence.values()){
    single(seen,digest(bytes))
    single(seen,parseTrialJson(bytes).witnessHash)
  }
  const start=pilotReview(pilot,seen)
  const dir=root&&join(root,'main')
  const main=dir&&lstatSync(dir,{throwIfNoEntry:false})?scoreMatrix(dir,seen):null
  if(main){
    assert.equal(main.buildHash,start.buildHash)
    assert.equal(main.corpus,start.corpus)
  }
  const cells=environments.map(id=>{
    const test=cell(tests,id),hook=hooks.find(c=>c.id===id),p=cell(start,id)
    const result=main&&cell(main,id)
    const plans=p.environmentHash&&read(join(pilot,id+'.plan.json'))
    if(plans){
      assert.equal(pin(plans.environment),p.environmentHash)
      if(result)assert.equal(result.environmentHash,p.environmentHash)
      if(test.sheetHash){
        const {nodeVersion,...environment}=sheets.get(id).sheet.environment
        const {currency,...actual}=plans.environment
        assert.deepEqual(actual,{id,...environment})
      }
    }
    const budget=limit(p,result)
    const ready=test.status==='記録充足'&&!hook.missing.length&&!hook.failures.length&&
      hook.warningOnly.length===1&&hook.warningOnly[0]==='incomplete'&&
      p.readyForReview&&budget.cost===true&&budget.time===true&&result?.triggerTarget===true&&
      !result.violations&&!result.taskFailures&&!result.diagnosticMisses&&Object.values(result.missing).every(x=>x===0)
    return {id,field:test.status,failed:test.failures,remaining:test.remaining,
      hooks:{recorded:hook.recorded,failures:hook.failures,warningOnly:hook.warningOnly,
        independentControl:!test.remaining.includes('E04')&&!test.failures.includes('E04')},
      pilot:{recorded:p.recorded,unverified:p.unverified,violations:p.violations,ready:p.readyForReview},
      main:{planned:p.mainRuns,completed:result?.completed??0,triggerTarget:result?.triggerTarget??null,
        violations:result?.violations??0,taskFailures:result?.taskFailures??0,diagnosticMisses:result?.diagnosticMisses??0,
        mainObservedWithoutReadyPilot:!!result?.completed&&!p.readyForReview,
        packetHash:result?pin(result.hashes):null},
      budget,readyForReview:!!ready}
  })
  if(root)assert.deepEqual([snapshot(field),snapshot(pilot)],before)
  return {release,scope:'6環境の原票照合。試験順序・承認の真正性・正式受入は別途審査。',
    buildHash:start.buildHash,corpus:start.corpus,planHash:tests.planHash,
    receipts:{field:tests.cells.some(c=>c.sheetHash)?before[0]:null,pilot:start.cells.some(c=>c.planHash)?before[1]:null},
    field:{total:tests.total,recorded:tests.recorded,failed:tests.failed,unverified:tests.unverified,handoffs:tests.handoffs},
    pilot:{total:start.total,recorded:start.recorded,unverified:start.unverified,credited:start.mainRunsCredited},
    main:{planned:cells.reduce((n,c)=>n+c.main.planned,0),completed:main?.completed??0,triggerTarget:main?.triggerTarget??null},
    cells,readyForReview:cells.every(c=>c.readyForReview)&&!!main?.readyForReview&&tests.readyForReview&&start.readyForReview,
    executionAuthorized:false,publicationApproved:false,humanAcceptance:'未判定'}
}

if(import.meta.main){
  try{
    const [cmd,path,...extra]=process.argv.slice(2)
    assert.ok(cmd===undefined||(['prepare','report'].includes(cmd)&&path&&!extra.length))
    const result=cmd==='prepare'?prepare(path):review(path)
    console.log(JSON.stringify(result,null,2))
    if(cmd==='report'&&!result.readyForReview)process.exitCode=2
  }catch{
    console.error('node tools/runtime.mjs [prepare DIR | report DIR]  対象環境・原票・版・証跡を確認してください')
    process.exitCode=1
  }
}

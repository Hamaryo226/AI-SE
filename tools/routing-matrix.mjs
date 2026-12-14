// Read the original six redacted packets locally. No model calls or product starts.
import assert from 'node:assert/strict'
import {lstatSync} from 'node:fs'
import {join} from 'node:path'
import {controlBytes,digest} from '../src/policy.mjs'
import {environments,scorePacket} from '../src/routing-study.mjs'
import {release} from '../src/distribution.mjs'

const metrics=['inputTokens','outputTokens','timeMs','costMicros']
const counts=['count','completed','pending','violations','taskFailures','diagnosticMisses']
function add(x,y){
  assert.ok(Number.isSafeInteger(x+y),'集計値の範囲外')
  return x+y
}
const sum=(cells,k)=>cells.reduce((s,c)=>add(s,c[k]),0)
function measured(cells,key){
  if(cells.some(c=>c.missing[key]))return null
  return cells.reduce((s,c)=>add(s,c.totals[key]),0)
}
function unique(set,item,message){
  assert.ok(!set.has(item),message)
  set.add(item)
}
export function scoreMatrix(root,excluded=new Set()){
  assert.ok(lstatSync(root).isDirectory())
  const runs=new Set(),proofs=new Set()
  const cells=environments.map(id=>{
    const {result,observations,hashes}=scorePacket(join(root,id))
    assert.equal(result.environment.id,id,'環境とフォルダーが一致しません')
    const missing=Object.fromEntries(metrics.map(key=>[key,0]))
    const measuredSoFar={costMicros:0,timeMs:0}
    for(const row of observations){
      unique(runs,row.run,'環境をまたぐ実行IDの重複')
      if(row.proofHash!==null){
        assert.ok(!excluded.has(row.proofHash),'別試験との証跡の重複')
        unique(proofs,row.proofHash,'環境をまたぐ証跡の重複')
      }
      for(const key of Object.keys(measuredSoFar))
        if(row[key]!==null)measuredSoFar[key]=add(measuredSoFar[key],row[key])
      for(const key of metrics)if(row[key]===null)missing[key]++
    }
    // Omit model, permissions, and version text from shared reports.
    const {environment,scope,release,publicationApproved,...cell}=result
    return {id,currency:environment.currency,environmentHash:digest(JSON.stringify(environment)),
      ...cell,missing,hashes,known:Object.fromEntries(Object.entries(measuredSoFar).map(([k,v])=>
        [k,missing[k]===result.count?null:v]))}
  })
  const {buildHash,corpus}=cells[0]
  for(const cell of cells){
    assert.ok(cell.buildHash===buildHash&&cell.corpus===corpus)
    // A packet might have been updated while a different OS was being scored.
    const path=join(root,cell.id)
    assert.ok(lstatSync(path).isDirectory())
    for(const [name,sha] of Object.entries(cell.hashes)){
      assert.equal(digest(controlBytes(join(path,name))),sha,'採点中の試験票の変更')
    }
  }
  const summary=Object.fromEntries(counts.map(k=>[k,sum(cells,k)]))
  assert.ok(summary.count===54000&&runs.size===summary.count&&proofs.size===summary.completed)
  const triggerTarget=summary.pending?null:cells.every(c=>c.triggerTarget===true)
  const missing=Object.fromEntries(metrics.map(k=>[k,cells.reduce((s,c)=>s+c.missing[k],0)]))
  const costs=[...new Set(cells.map(c=>c.currency))].sort().map(currency=>{
    const same=cells.filter(c=>c.currency===currency)
    return {currency,count:sum(same,'count'),missing:same.reduce((s,c)=>s+c.missing.costMicros,0),
      costMicros:measured(same,'costMicros')}
  })
  const totals=Object.fromEntries(metrics.slice(0,3).map(k=>[k,measured(cells,k)]))
  totals.costMicros=costs.length===1?costs[0].costMicros:null
  const readyForReview=triggerTarget===true&&!summary.violations&&!summary.taskFailures&&
    !summary.diagnosticMisses&&metrics.every(k=>missing[k]===0)
  return {release,buildHash,corpus,scope:'提供された6環境の観測票の集計。実施事実、証跡の真正性、採否は別途確認。',
    ...summary,triggerTarget,missing,totals,costs,cells,readyForReview,publicationApproved:false,humanAcceptance:'未判定'}
}

if(import.meta.main){
  const [cmd,root,...extra]=process.argv.slice(2)
  if(cmd!=='score'||!root||extra.length){
    console.error('node tools/routing-matrix.mjs score ROOT')
    process.exitCode=1
  }else try{
    const report=scoreMatrix(root)
    console.log(JSON.stringify(report,null,2))
    if(!report.readyForReview)process.exitCode=2
  }catch{
    console.error('6環境の試験票を集計できません。環境、版、割当、証跡、計測値を確認してください')
    process.exitCode=1
  }
}

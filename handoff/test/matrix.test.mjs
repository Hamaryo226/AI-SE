import assert from 'node:assert/strict'
import {before,test} from 'node:test'
import {matrix} from '../matrix.mjs'

// 同じ合成案件の観測値を共有する。試験の件数を独立した合格項目に換算しない。
let result
const observations=[]
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
const reports={}
before(()=>{result=matrix((value,{args})=>{
  observations.push(value)
  const r=spawnSync(process.execPath,[join(import.meta.dirname,'../preflight.mjs'),...args],{encoding:'utf8'})
  assert.equal(r.status,2,r.stderr)
  reports[value.kind]=JSON.parse(r.stdout)
})})
test('全役割の事前検査は設計保留を維持し、仮記号と旧証跡を区別する',()=>{
  for(const [kind,issues] of Object.entries({normal:0,placeholder:152,priorEvidenceReference:41})){
    const r=reports[kind]
    assert.equal(r.status,'hold')
    assert.equal(r.withheld,3)
    assert.equal(r.flagged,issues?41:0)
    assert.equal(r.findings.length,issues)
    assert.equal(r.publicationApproved,false)
    assert.equal(r.executionAllowed,false)
    assert.equal(r.deliveryVerified,false)
  }
})

test('旧26成果の43宛先は40方向。現行は画面へのレビュー返却を加え41方向、別に設計保留3方向',()=>{
  assert.equal(result.release,'0.16.11')
  assert.deepEqual(result.legacy,{outputs:26,recipients:43,distinctDirections:40})
  assert.equal(result.roles,24)
  assert.equal(result.humanRecipients,13)
  assert.equal(result.directions,44)
  assert.equal(result.packets,41)
  assert.equal(result.fields,152)
  assert.deepEqual(result.withheld,['database','api','infrastructure'].map(to=>({
    from:'architect',to,reason:'設計責任者の承認待ち'
  })))
  assert.equal(result.prematureDesignDraftsRejected,3)
})

test('41方向ごとに別役割・別担当・資料欠落・欄欠落・空白・記録後の証跡変更を個別に拒否',()=>{
  assert.deepEqual(result.rejected,{
    wrongRole:41,wrongRecipient:41,missingDraft:41,missingField:41,blank:41,changedEvidence:41
  })
  assert.deepEqual(result.actors,{selfRejected:44,independentPairsRejected:11,recordedAuthorRejected:true})
})

test('前提の変化を依存項目まで伝え、無関係な用語表を照合対象に残す',()=>{
  assert.deepEqual(result.changes,{
    unknownHeld:3,
    changedDependency:{inspect:['TERMS'],hold:[
      {id:'DISPLAY',reasons:['前提変更']},{id:'PRINT',reasons:['前提が保留']}
    ]},
    actorReplacementRejected:true,newReviewerPatchRejected:true,staleDraftsRejected:true,
    withheldRemovalRejected:true,priorTestFileRejected:true
  })
})

test('書式点検の限界を再現。仮記号だけの全欄・初めから旧原票を参照する草案も記録と照合を通過',()=>{
  const observed={recorded:41,inspected:41,readiness:'hold'}
  assert.deepEqual(result.contentLimits,{placeholder:observed,priorEvidenceReference:observed,contentVerified:false})
  assert.equal(result.mode,'inspect-only')
  assert.equal(result.readiness,'hold')
  assert.equal(result.humanAcceptance,'pending')
  for(const key of ['executionAllowed','approvalTransferred','deliveryVerified','startNextSprint'])
    assert.equal(result[key],false)
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result)
  assert.doesNotMatch(JSON.stringify(result),/[\\/]/)
})

test('照合済み3組の全41草案を独立に観測できる',()=>{
  assert.deepEqual(observations.map(o=>o.kind),['normal','placeholder','priorEvidenceReference'])
  const [normal,empty,prior]=observations
  const {currentEvidenceHash,priorEvidenceHash}=normal
  assert.notEqual(currentEvidenceHash,priorEvidenceHash)
  for(const sample of observations){
    assert.equal(sample.currentEvidenceHash,currentEvidenceHash)
    assert.equal(sample.priorEvidenceHash,priorEvidenceHash)
    assert.equal(Object.keys(sample.packets).length,41)
  }
  for(const [name,{from,to,sections}] of Object.entries(normal.packets)){
    assert.equal(name,from+'--'+to+'.json')
    assert.ok(Object.values(sections).every(value=>value.includes(currentEvidenceHash)))
    assert.ok(Object.values(empty.packets[name].sections).every(value=>value==='?'))
    assert.equal(Object.values(prior.packets[name].sections).filter(value=>value.includes(priorEvidenceHash)).length,1)
  }
})

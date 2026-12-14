import test from 'node:test'
import assert from 'node:assert/strict'
import {digest} from '../../governed/src/policy.mjs'
import {binding,joinMeasurements} from '../meter.mjs'

const bytes=v=>Buffer.from(JSON.stringify(v))
const hash=v=>digest(bytes(v))
function prepare(step='use',change=()=>{}){
  const runs=[1,2,3].map(trial=>({
    binding:binding({phase:'revised',step,trial,task:bytes('rule'),data:bytes('batch'),
      conditions:bytes('test'),guide:bytes(step==='use'?'skill'+trial:'guide'),
      previous:step==='improve'?bytes('draft'+trial):null,output:bytes('answer'+trial)}),
    score:hash('score'+trial),quality:true
  }))
  const meters=runs.map(({binding},i)=>({activity:hash(binding),record:hash('source'+i),
    values:{inputTokens:i+1,outputTokens:i+3,elapsedMs:600,costMicroYen:Number.MAX_SAFE_INTEGER}}))
  change(runs,meters)
  const receipts=meters.map(m=>m?bytes(m):null)
  const register=bytes(runs.map(({binding},i)=>({trial:i+1,activity:hash(binding),receipt:receipts[i]?digest(receipts[i]):null})))
  const grades=bytes(runs.map(r=>hash([r.binding,r.score,r.quality])))
  return [runs,register,digest(register),receipts,grades,digest(grades)]
}
test('作成、改善、利用の各3試行で成果物と原票を突合、合計は安全な整数を超えても正確',()=>{
  for(const step of ['create','improve','use']){
    const result=joinMeasurements(...prepare(step))
    assert.equal(result.totals.costMicroYen.sum,'27021597764222973')
    assert.equal(result.totals.inputTokens.sum,'6')
    assert.equal(result.totals.elapsedMs.sum,'1800')
    assert.equal(result.quality,true)
    assert.equal(result.complete,true)
    assert.equal(result.comparisonApproved,false)
  }
})
test('課題、作成物、初版、利用結果、試行番号、条件、原票、採点や判定を単独で替えた場合は拒否',()=>{
  for(const key of ['task','data','conditions','previous','guide','output','phase','step','trial']){
    const args=prepare('improve')
    args[0][1].binding[key]=hash('other')
    assert.throws(()=>joinMeasurements(...args))
  }
  for(const mutate of [
    a=>a[0][0].quality=false,a=>a[0][2].score=hash('other'),a=>a[1]=bytes([]),
    a=>a[3].reverse(),a=>a[4]=bytes([]),a=>a[3][0]=null,
    a=>a[3][2]=bytes({values:{inputTokens:1}})
  ]){
    const args=prepare()
    mutate(args)
    assert.throws(()=>joinMeasurements(...args))
  }
})
test('計測元の二重使用、対照とスキルの混在、別活動の原票と不正金額を拒否',()=>{
  for(const mutate of [
    (r,m)=>m[1].record=m[0].record,(r,m)=>m[1].activity=m[0].activity,
    (r,m)=>m[0].values.costMicroYen=-1,(r,m)=>m[0].values.inputTokens=1.2,
    (r,m)=>{r[0].binding.guide=null;m[0].activity=hash(r[0].binding)},
    (r,m)=>{r[2].binding.task=hash('other');m[2].activity=hash(r[2].binding)}
  ])assert.throws(()=>joinMeasurements(...prepare('use',mutate)))
})
test('未計測とゼロの区別、品質の未判定と不合格を保持',()=>{
  for(const q of [null,false]){
    const out=joinMeasurements(...prepare('use',(runs,meters)=>{
      meters[0].values.elapsedMs=0
      meters[1].values.inputTokens=null
      meters[2]=null
      runs[0].quality=q
    }))
    assert.equal(out.complete,false)
    assert.deepEqual(out.totals.elapsedMs,{observed:2,sum:null})
    assert.deepEqual(out.totals.inputTokens,{observed:1,sum:null})
    assert.equal(out.quality,q)
  }
})

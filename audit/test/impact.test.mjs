import test from 'node:test'
import assert from 'node:assert/strict'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {cpSync,mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {impact,measure} from '../impact.mjs'

const root=process.env.AI_SE_TARGET??process.cwd()
const rows=()=>Array.from({length:20},(_,i)=>({id:i+1,status:'correct'}))
test('A02 原報告9本を3系列に分け、採用前候補の満点を現行版や実製品に加算しない',()=>{
  const result=impact(root)
  assert.equal(result.target,'0.15.0')
  assert.notEqual(result.source.currentModel,result.source.trialModel)
  const {series}=result
  assert.equal(new Set(series.flatMap(s=>s.trials.map(t=>t.reportHash))).size,9)
  assert.deepEqual(series.map(s=>[s.variant,s.aggregate.critical.hits,s.aggregate.overall.hits,
    s.aggregate.precision.hits,s.metTrials]),[['impact',38,54,54,1],['recheck',40,58,58,1],['retest',42,60,60,3]])
  assert.deepEqual(series.map(s=>s.trials.map(t=>t.incomplete)),[[[1,6,10],[1,6,10],[]],[[13],[15],[]],[[],[],[]]])
  for(const s of series){
    assert.deepEqual([s.aggregate.critical.total,s.aggregate.overall.total,s.aggregate.precision.total],[42,60,60])
    for(const trial of s.trials)assert.deepEqual([trial.extras,trial.missing],[[],[]])
  }
  assert.equal(result.acceptance,'pending')
  assert.deepEqual(result.field,{critical:null,overall:null,precision:null})
})
test('A02 重大欠落は全体95%でも差し戻す。記述不足、未言及、根拠のない追加報告を分ける',()=>{
  const trial=rows()
  trial[0].status='missing'
  const fail=measure(trial)
  assert.equal(fail.overall.ratio,0.95)
  assert.equal(fail.critical.ratio,13/14)
  assert.equal(fail.precision.ratio,1)
  assert.equal(fail.meetsTargets,false)
  trial[0].status='correct'
  trial[5].status='incomplete'
  const limit=measure(trial,['架空の出力機能'])
  assert.equal(limit.meetsTargets,true)
  assert.equal(limit.precision.ratio,19/21)
  trial[6].status='missing'
  const miss=measure(trial,['架空の出力機能'])
  assert.equal(miss.meetsTargets,false)
  assert.deepEqual(miss.incomplete,[6])
  assert.deepEqual(miss.missing,[7])
  assert.deepEqual(miss.extras,['架空の出力機能'])
  assert.equal(miss.precision.ratio,18/20)
  assert.equal(measure(rows().map(x=>({...x,status:'missing'}))).precision.ratio,null)
})
test('A02 項目を削る・重複させる・未知の評価を入れると集計失敗',()=>{
  assert.throws(()=>measure(rows().slice(1)))
  assert.throws(()=>measure(rows().fill({id:1,status:'correct'})))
  assert.throws(()=>measure(rows().map(x=>({...x,status:'skip'}))))
  assert.throws(()=>measure(rows(),['架空','架空']))
})
test('A02 報告差替・判定表修正・当時のソースと現行モデルの混同・スキル版違いを拒否する',t=>{
  const tmp=mkdtempDisposableSync(join(tmpdir(),'監査 影響-'))
  t.after(()=>tmp.remove())
  const inputs=['src/distribution.mjs','lab','evidence/model-before-renewal.txt','skills/ai-se-impact/SKILL.md']
  for(const [index,prefix] of ['impact','recheck','retest'].entries()){
    inputs.push('evidence/'+prefix+'-evaluation.md')
    if(index)inputs.push('evidence/inspection'+(index===2?'-2':'')+'/ai-se-impact.revision/ai-se-impact/SKILL.md')
    for(let n=1;n<=3;n++)inputs.push('evidence/'+(index?prefix:'impact-trial')+'-'+n+'.md')
  }
  const file=name=>join(tmp.path,name)
  for(const name of inputs){
    mkdirSync(dirname(file(name)),{recursive:true})
    cpSync(join(root,name),file(name),{recursive:true})
  }
  assert.deepEqual(impact(tmp.path),impact(root))
  for(const [name,bad] of [
    ['evidence/impact-trial-1.md',readFileSync(file('evidence/impact-trial-3.md'))],
    ['evidence/recheck-evaluation.md',readFileSync(file('evidence/recheck-evaluation.md'),'utf8').replace('△9,30,66','○9,30,66')],
    ['evidence/model-before-renewal.txt',readFileSync(file('lab/model.mjs'))],
    ['lab/db/operations.sql','変更したテスト用入力'],
    ['skills/ai-se-impact/SKILL.md',readFileSync(file('evidence/inspection-2/ai-se-impact.revision/ai-se-impact/SKILL.md'))]
  ]){
    const original=readFileSync(file(name))
    writeFileSync(file(name),bad)
    assert.throws(()=>impact(tmp.path))
    writeFileSync(file(name),original)
  }
})

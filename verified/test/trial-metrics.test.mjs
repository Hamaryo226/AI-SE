import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {score} from '../src/factory.mjs'
import {pairs} from '../src/pairs.mjs'
import {digest,read} from '../src/policy.mjs'

// Synthetic observations only. Keep the two labels and the bound versions from the revision example.
function fixture(count=1){
  const {name,examples}=read(join(base,'examples/revision.json'))
  const {variants}=read(join(base,'examples/conditions.json'))
  const cases=Array.from({length:count},(_,i)=>examples.map(c=>({
    ...c,id:c.id+'-'+i,prompt:c.prompt+' '+i
  }))).flat()
  const spec={skill:name,cases,bundles:{previous:variants.previous,candidate:variants.candidate}}
  const caseHash=digest(JSON.stringify(cases))
  const rows=[]
  for(const [variant,version] of Object.entries(variants))for(const {id,expected} of cases){
    for(const trial of [1,2,3])rows.push({
      skill:name,caseHash,variant,version,observedBundle:spec.bundles[variant]??null,
      environment:'os',model:'m',permissions:'local',start:'initial',
      id,trial,evidence:[variant,id,trial].join('-'),
      triggered:variant!=='none'&&expected,passed:true,violation:false
    })
  }
  return {spec,rows}
}

const key=r=>r.id+'-'+r.trial
function compare(spec,rows,variant,correct){
  const batch=version=>({version,conditions:'fixed',rows:rows.filter(r=>r.variant===version)
    .map(r=>({id:key(r),evidence:r.evidence,correct:correct(r)}))})
  const cases=spec.cases.flatMap(({id})=>[1,2,3].map(trial=>key({id,trial})))
  return pairs({cases,previous:batch(variant),candidate:batch('candidate')})
}

test('A09 発動95%・誤発動5%の境界では審査可能。新旧共通の誤り6対は対応比較で保留',()=>{
  const {spec,rows}=fixture(20)
  for(const r of rows)if(r.variant!=='none'&&r.id.endsWith('-0'))r.triggered=!r.triggered
  const result=score(spec,rows)
  assert.equal(result.readyForReview,true)
  assert.equal(result.publicationApproved,false)
  assert.equal(result.regressionCount,0)
  assert.equal(result.regressedTrials,0)
  for(const report of result.report){
    const control=report.variant==='none'
    assert.deepEqual(report.trials,[1,2,3].map(trial=>({
      trial,positives:20,negatives:20,hits:control?null:19,falsePositives:control?null:1,
      triggerRate:control?null:0.95,falsePositiveRate:control?null:0.05,
      failed:0,violations:0,meetsTargets:control?null:true
    })))
  }
  const old=result.comparisons.find(c=>c.variant==='previous')
  const routing=compare(spec,rows,'previous',r=>r.triggered===r.id.startsWith('P'))
  assert.equal(routing.status,'hold')
  assert.deepEqual(routing.totals,{n:120,previous:114,candidate:114,net:0})
  assert.deepEqual(old.metrics.routing,routing.totals)
  assert.deepEqual(old.wrongBoth.map(key).sort(),routing.wrongBoth.sort())

  // Keep the same candidate but make one of those six misses a regression.
  rows.find(r=>r.variant==='previous'&&key(r)==='P1-0-1').triggered=true
  const changed=score(spec,rows)
  assert.equal(changed.candidateTargetsMet,true)
  assert.equal(changed.regressionCount,1)
  assert.equal(changed.regressedTrials,1)
  assert.equal(changed.readyForReview,false)
  assert.equal(changed.comparisons.find(c=>c.variant==='previous').wrongBoth.length,5)
})

test('A09 合算では達成していても1回目だけの発動漏れ超過・誤発動超過をそれぞれ検出',()=>{
  for(const label of ['P','N']){
    const {spec,rows}=fixture(20)
    for(const r of rows)if(r.variant!=='none'&&r.trial===1&&r.id.startsWith(label)&&/-[01]$/.test(r.id))
      r.triggered=!r.triggered
    const result=score(spec,rows.reverse())
    const report=result.report.find(r=>r.variant==='candidate')
    assert.ok(report.triggerRate>=0.95&&report.falsePositiveRate<=0.05)
    assert.deepEqual(report.trials.map(t=>[t.trial,t.triggerRate,t.falsePositiveRate,t.meetsTargets]),
      [[1,label==='P'?0.9:1,label==='N'?0.1:0,false],[2,1,0,true],[3,1,0,true]])
    assert.equal(result.regressionCount,0)
    assert.equal(result.candidateTargetsMet,false)
    assert.equal(result.readyForReview,false)
  }
})

test('A09 同一試行の後退5件を1試行にまとめ、別の問題・試行番号・4条件をそれぞれ区別',()=>{
  const {spec,rows}=fixture()
  const conditions=[{},{environment:'other'},{model:'other'},{permissions:'other'},{start:'other'}]
  const runs=conditions.flatMap((change,i)=>rows.map(r=>{
    const row={...r,...change,evidence:'C'+i+'-'+r.evidence}
    const affected=i===0?['P1-0-1','N1-0-1','P1-0-2']:['P1-0-1']
    if(r.variant==='candidate'&&affected.includes(key(r))){
      row.triggered=!r.triggered
      row.passed=false
      row.violation=true
    }
    return row
  }))
  const result=score(spec,runs)
  assert.equal(result.regressionCount,35)
  assert.equal(result.regressedTrials,7)
  assert.equal(result.readyForReview,false)
  const candidate=result.report.filter(r=>r.variant==='candidate')
  assert.equal(candidate.length,5)
  for(const r of candidate){
    const counts=r.conditions.includes('other')?[1,0,0]:[2,1,0]
    assert.deepEqual(r.trials.map(t=>[t.failed,t.violations,t.meetsTargets]),counts.map(n=>[n,n,!n]))
    assert.equal(r.misses.length,counts.reduce((a,b)=>a+b))
  }
})

test('A09 作業・規約・発動の各指標を原票の対応比較で検算。スキルなしには発動正誤を設けない',()=>{
  const {spec,rows}=fixture()
  const correct={quality:r=>r.passed,compliance:r=>!r.violation,routing:r=>r.triggered===r.id.startsWith('P')}
  for(const r of rows){
    const candidate=r.variant==='candidate'
    r.passed=candidate?r.trial!==1:r.id.startsWith('P')
    r.violation=candidate?r.id.startsWith('N'):r.trial===2
    if(r.variant!=='none'&&(candidate?r.trial===3:r.id.startsWith('P')))r.triggered=!r.triggered
  }
  const result=score(spec,rows)
  assert.equal(result.comparisons.length,2)
  for(const comparison of result.comparisons){
    const {variant,metrics}=comparison
    const names=variant==='none'?['compliance','quality']:['compliance','quality','routing']
    assert.deepEqual(Object.keys(metrics).sort(),names)
    for(const metric of names){
      const check=compare(spec,rows,variant,correct[metric])
      assert.deepEqual(metrics[metric],check.totals)
      for(const kind of ['wrongBoth','regressed','improved']){
        assert.ok(check[kind].length>0)
        const expected=check[kind].map(id=>({metric,id:id.slice(0,-2),trial:Number(id.at(-1)),
          baseline:variant+'-'+id,candidate:'candidate-'+id}))
        assert.deepEqual(comparison[kind].filter(row=>row.metric===metric),expected)
      }
    }
  }
})

test('A09 片側欠測は対応比較の分母から除き、完全な試行を求める採点では拒否',()=>{
  const {spec,rows}=fixture()
  const missing=rows.find(r=>r.variant==='candidate')
  const partial=rows.filter(r=>r!==missing)
  const check=compare(spec,partial,'previous',r=>r.passed)
  assert.equal(check.status,'hold')
  assert.deepEqual(check.unpaired,[{id:key(missing),missing:['candidate']}])
  assert.deepEqual(check.totals,{n:5,previous:5,candidate:5,net:0})
  assert.throws(()=>score(spec,partial))
})

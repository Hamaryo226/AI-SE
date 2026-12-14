import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {base} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import {prepare, collect} from '../src/evaluation.mjs'
import {score} from '../src/factory.mjs'

function fixture(t) {
  const area=mkdtempDisposableSync(join(tmpdir(),'採点 版照合-'))
  t.after(()=>area.remove())
  const spec={skill:'ai-se-synthetic',cases:[
    {id:'P',prompt:'対象の合成例',expected:true},
    {id:'N',prompt:'対象外の合成例',expected:false}
  ],bundles:{previous:'a'.repeat(64),candidate:'b'.repeat(64)}}
  const settings={environment:'test',model:'fixture',permissions:'local',start:'initial',
    variants:{none:'without-skill',...spec.bundles}}
  const {path}=prepare(spec,settings,area.path)
  const plan=read(join(path,'private','plan.json'))
  const observations=plan.assignments.map(({run,id,variant})=>({
    run,evidence:run,triggered:variant!=='none'&&id==='P',passed:true,violation:false,
    observedBundle:spec.bundles[variant]??null,timeMs:1.5,cost:0.125,tokens:7
  })).reverse()
  const rows=collect(spec,plan,observations)
  function cli(status,...inputs) {
    const files=inputs.map((input,i)=>{
      const file=join(area.path,i+'.json')
      writeFileSync(file,typeof input==='string'?input:JSON.stringify(input))
      return file
    })
    const r=spawnSync(process.execPath,[join(base,'ai-se.mjs'),'score',...files],{encoding:'utf8'})
    assert.equal(r.status,status,r.stderr)
    if(status===1)assert.equal(r.stdout,'')
    else return JSON.parse(r.stdout)
  }
  return {spec,plan,observations,rows,cli}
}

test('A09 同梱版を固定した3条件の両採点形式で結果が一致し、小数の時間・費用を保持する',t=>{
  const {spec,plan,observations,rows,cli}=fixture(t)
  const result=cli(0,spec,plan,observations)
  assert.deepEqual(cli(0,spec,rows),result)
  assert.equal(result.readyForReview,true)
  assert.equal(result.publicationApproved,false)
  assert.equal(result.report.length,3)
  for(const r of result.report) {
    assert.equal(r.cases,6)
    assert.deepEqual([r.meanTimeMs,r.meanCost,r.meanTokens],[1.5,0.125,7])
    assert.deepEqual(r.misses,[])
  }
})

test('A09 スキルなしの陽性例で未発動は正常。作業失敗と規約違反は証跡を残す',t=>{
  const {spec,rows}=fixture(t)
  const controls=rows.filter(r=>r.variant==='none')
  controls[0].passed=false
  controls[1].violation=true
  const report=score(spec,rows).report.find(r=>r.variant==='none')
  assert.equal(report.meetsTargets,null)
  assert.deepEqual(report.misses,controls.slice(0,2).map(({id,trial,evidence})=>({id,trial,evidence})))
})

test('A09 版指定が片側だけなら拒否。両側ともない従来形式は集計だけで、観測版を黙って捨てない',t=>{
  const {spec,plan,observations,rows,cli}=fixture(t)
  const legacy={skill:spec.skill,cases:spec.cases}
  const {bundles,...oldPlan}=plan
  const oldObs=observations.map(({observedBundle,...rest})=>rest)
  const oldRows=rows.map(({observedBundle,...rest})=>rest)
  assert.throws(()=>collect(spec,oldPlan,observations))
  assert.throws(()=>collect(legacy,plan,oldObs))
  assert.throws(()=>collect(legacy,oldPlan,observations.map(o=>({...o,observedBundle:bundles.previous}))))
  assert.throws(()=>score(legacy,rows.map(r=>({...r,observedBundle:bundles.previous}))))
  const result=cli(2,legacy,oldPlan,oldObs)
  assert.deepEqual(cli(2,legacy,oldRows),result)
  assert.equal(result.candidateTargetsMet,true)
  assert.equal(result.hasControl,true)
  assert.equal(result.readyForReview,false)
})

test('A09 指定した版が1環境で丸ごと欠けると比較できない。新規候補のみの2条件と区別する',t=>{
  const {spec,rows}=fixture(t)
  for(const missing of ['previous','candidate']) {
    const other=rows.filter(r=>r.variant!==missing)
      .map(r=>({...r,environment:'another',evidence:'other-'+r.evidence}))
    assert.throws(()=>score(spec,[...rows,...other]))
  }
  const fresh={...spec,bundles:{candidate:spec.bundles.candidate}}
  assert.equal(score(fresh,rows.filter(r=>r.variant!=='previous')).readyForReview,true)
  assert.equal(score(spec,rows.filter(r=>r.variant!=='none')).readyForReview,false)
})

test('A09 試行時の版違い、対照群への混入、割当と矛盾する余分な列を拒否する',t=>{
  const {spec,plan,observations,rows}=fixture(t)
  for(const variant of ['previous','candidate','none']) {
    const row=rows.find(r=>r.variant===variant)
    const wrong=variant==='previous'?spec.bundles.candidate:spec.bundles.previous
    assert.throws(()=>score(spec,rows.map(r=>r===row?{...r,observedBundle:wrong}:r)))
    assert.throws(()=>collect(spec,plan,observations.map(o=>
      o.evidence===row.evidence?{...o,observedBundle:wrong}:o)))
  }
  for(const key of ['version','variant','id','model','environment']) {
    assert.throws(()=>collect(spec,plan,[{...observations[0],[key]:'other'},...observations.slice(1)]))
  }
  assert.throws(()=>score(spec,[{...rows[0],approved:true},...rows.slice(1)]))
})

test('A09 CLIで整数に丸まる試行番号・トークン数とゼロに丸まる測定値を拒否する',t=>{
  const {spec,plan,observations,rows,cli}=fixture(t)
  function rounded(input,field,raw) {
    const text=JSON.stringify(input)
    const changed=text.replace('"'+field+'":'+JSON.parse(raw),'"'+field+'":'+raw)
    assert.notEqual(changed,text)
    assert.deepEqual(JSON.parse(changed),input)
    return changed
  }
  cli(1,spec,rounded(rows,'trial','1.00000000000000001'))
  cli(1,spec,rounded(plan,'trial','1.00000000000000001'),observations)
  cli(1,spec,rounded(rows,'tokens','7.00000000000000001'))
  cli(1,spec,plan,rounded(observations,'tokens','7.00000000000000001'))
  for(const field of ['cost','timeMs']) {
    const zero=observations.map(o=>({...o,[field]:0}))
    cli(1,spec,plan,rounded(zero,field,'1e-999'))
  }
})

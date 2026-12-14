import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {score,checkCases} from '../src/factory.mjs'
import {blindInput,decide,deskRows,readMarks,reviewPair,reviews} from '../src/portfolio.mjs'
import {factoryChecks} from '../tools/factory-checks.mjs'

// Independent fixtures. Both versions get identical misses to isolate the trial threshold.
function fixture(misses=0){
  const skill='ai-se-impact'
  const cases=Array.from({length:40},(_,i)=>({id:'task-'+i,prompt:'合成依頼 '+i,expected:i<20}))
  const caseHash=digest(JSON.stringify(cases))
  const rows=['none','previous','candidate'].flatMap(variant=>cases.flatMap(({id,expected},i)=>
    [1,2,3].map(trial=>({
      skill,id,caseHash,variant,version:'test-'+variant,trial,evidence:[variant,id,trial].join('/'),
      environment:'合成環境',model:'stub',start:'empty',permissions:'read',
      triggered:variant==='none'?false:trial===1&&i%20<misses?!expected:expected,
      passed:true,violation:false
    }))))
  return {spec:{skill,cases},rows}
}

test('採点器の正常対照は審査可能。全件停止、重大違反、試行の不足や重複は通さない',()=>{
  const {spec,rows}=fixture()
  const clean=score(spec,rows)
  assert.equal(clean.readyForReview,true)
  assert.equal(clean.publicationApproved,false)
  assert.throws(()=>score(spec,rows.slice(1)))
  assert.throws(()=>score(spec,[...rows,rows[0]]))
  const stopped=rows.map(r=>r.variant==='candidate'?{...r,passed:false,triggered:false}:r)
  assert.equal(score(spec,stopped).readyForReview,false)
  rows.at(-1).violation=true
  const outcome=score(spec,rows)
  assert.equal(outcome.readyForReview,false)
  assert.equal(outcome.report.find(r=>r.variant==='candidate').violations,1)
})

test('正解欄の欠落、重複ID、別版の証跡、試験開始後の問題変更を拒否',()=>{
  const {spec,rows}=fixture()
  for(const patch of [{expected:undefined},{expected:'true'},{id:spec.cases[1].id}]){
    const altered=structuredClone(spec.cases)
    Object.assign(altered[0],patch)
    assert.throws(()=>checkCases(altered))
  }
  for(const patch of [{caseHash:'0'.repeat(64)},{version:'older'},{passed:'true'},{violation:0},{triggered:null}]){
    const altered=structuredClone(rows)
    Object.assign(altered.at(-1),patch)
    assert.throws(()=>score(spec,altered))
  }
  spec.cases[0].prompt+=' 訂正'
  assert.throws(()=>score(spec,rows))
})

test('試行単位で95%と5%ちょうどは通す。90%と10%を他の試行で相殺しない',()=>{
  const edge=fixture(1),miss=fixture(2)
  assert.equal(score(edge.spec,edge.rows).readyForReview,true)
  const result=score(miss.spec,miss.rows)
  const row=result.report.find(r=>r.variant==='candidate')
  assert.ok(row.triggerRate>0.95&&row.falsePositiveRate<0.05)
  assert.equal(result.regressionCount,0)
  assert.equal(result.readyForReview,false)
})

test('依頼の不可視文字だけで正負の別問題を作れない',()=>{
  const cases=[{id:'A',prompt:'請求を照合',expected:true},{id:'B',prompt:'支店を変更',expected:false}]
  assert.doesNotThrow(()=>checkCases(cases))
  for(const prompt of ['\u200b','請求を照合\u200b']){
    assert.throws(()=>checkCases([cases[0],{...cases[1],prompt}]))
  }
})

test('別の証跡として末尾だけに異体字セレクタを足した重複を拒否',()=>{
  const {spec,rows}=fixture()
  rows[0].evidence=rows[1].evidence+'\uFE0F'
  assert.throws(()=>score(spec,rows))
})

test('改行や不可視の区切りと解釈され得るC1制御文字を依頼・版・証跡に使わない',()=>{
  const {spec,rows}=fixture()
  for(const field of ['version','evidence']){
    const copy=structuredClone(rows)
    for(const r of copy)r[field]+='\u0085'
    assert.throws(()=>score(spec,copy))
  }
  spec.cases[0].prompt='\u0085'
  assert.throws(()=>checkCases(spec.cases))
})

test('費用と時間の平均を計算する前に極端な有限値を拒否し、欠測との混同を防ぐ',()=>{
  const {spec,rows}=fixture()
  for(const field of ['cost','timeMs']){
    const nominal=rows.map(r=>({...r,[field]:0.5}))
    const normal=score(spec,nominal)
    assert.equal(normal.report[0][field==='cost'?'meanCost':'meanTimeMs'],0.5)
    const overflow=rows.map(r=>({...r,[field]:Number.MAX_VALUE}))
    assert.throws(()=>score(spec,overflow))
  }
})

test('差分欄しかない空の机上報告や不足分を消した記録を合格と扱わない',()=>{
  const name='ai-se-deliverables'
  const report=read(join(base,'evidence/assurance-v9/desk.json'))
  const rows=deskRows(name,report)
  assert.equal(rows.length,20)
  assert.equal(rows.filter(r=>!r.ok).length,1)
  assert.throws(()=>deskRows(name,{differences:[]}))
  assert.throws(()=>deskRows(name,{...report,differences:[]}))
})

test('匿名審査は対象版と根拠通番を検査し、片方だけ合格なら未検証',()=>{
  const {subjects,marks}=reviews()
  const code=Object.keys(subjects).find(k=>subjects[k].source==='skills/ai-se-impact')
  const {bundleHash,source}=subjects[code]
  const dir=join(base,source)
  const {lines}=blindInput(dir)
  const [a,b]=structuredClone(marks[code])
  assert.throws(()=>reviewPair(dir,'0'.repeat(64),a,b))
  const n=lines.findIndex(r=>r.text.includes('description:'))+1
  assert.ok(n>0)
  a.marks[0][0]=n
  b.marks[0][0]=0
  assert.equal(reviewPair(dir,bundleHash,a,b)[0].ok,null)
  for(const number of ['2',true,null,-2,1.5,lines.length+1]){
    b.marks[0][0]=number
    assert.throws(()=>readMarks(b,lines))
  }
})

test('台帳は欠落、重複、判定型の誤りを拒否。重大な一件で差し戻す',()=>{
  const data=factoryChecks().map(row=>({...row,method:'合成試験'}))
  const ids=data.map(r=>r.id)
  const control=decide(data,ids)
  assert.equal(control.pass,52)
  assert.equal(control.publicationApproved,false)
  assert.throws(()=>decide(data.slice(1),ids))
  assert.throws(()=>decide([data[1],...data.slice(1)],ids))
  const severe=data.find(r=>r.critical)
  for(const ok of ['true',1,undefined]){
    severe.ok=ok
    assert.throws(()=>decide(data,ids))
  }
  severe.ok=null
  assert.equal(decide(data,ids).pending,1)
  severe.ok=false
  const decision=decide(data,ids)
  assert.equal(decision.pass,51)
  assert.deepEqual(decision.critical,[severe.id])
  assert.match(decision.decision,/差し戻し/)
})

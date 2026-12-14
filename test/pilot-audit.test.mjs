import test from 'node:test'
import assert from 'node:assert/strict'
import {allocation,combineMarks,classificationTotals,criterionTotals} from '../src/pilot-audit.mjs'
import {study} from '../tools/comparison-v11.mjs'
import {read} from '../src/policy.mjs'
const saved=file=>read(new URL('../evidence/comparison-v11/'+file+'.json',import.meta.url))
test('分類不能の試行を含む場合、誤候補化ゼロと報告しない',()=>{
  const valid={format:true,cases:[{different:['S03'],falseGo:['S03'],deltaError:[]}]}
  const invalid={format:false,cases:null}
  assert.deepEqual(classificationTotals([valid,valid,valid]),{scoredAnswers:3,wrong:3,falseGo:3,deltaErrors:0})
  for(const trials of [[invalid,valid,valid],[invalid,invalid,invalid]])
    assert.deepEqual(classificationTotals(trials),{scoredAnswers:trials.filter(t=>t.format).length,wrong:null,falseGo:null,deltaErrors:null})
  assert.throws(()=>classificationTotals([]))
})
test('各観点の一致分と保留を分け、判定の欠落を拒否する',()=>{
  const totals=criterionTotals([{marks:'0111111111'},{marks:'?111111111'},{marks:'1111111111'}])
  assert.deepEqual(totals[0],{criterion:1,pass:1,fail:1,pending:1})
  assert.deepEqual(totals[9],{criterion:10,pass:3,fail:0,pending:0})
  assert.throws(()=>criterionTotals([{marks:'1111'}]))
  assert.throws(()=>criterionTotals([]))
})
test('作成と利用を分離し、同じ担当ID・条件欠落・試行番号のすり替えを拒否',()=>{
  const key=saved('key')
  assert.equal(allocation(key).size,30)
  for(const inject of [
    k=>k.use[0].id=k.initial[0].id,
    k=>k.use[0].trial='1',
    k=>k.initial[0].arm='N',
    k=>k.arms.X=k.arms.Y,
    k=>k.revised.pop(),
    k=>k.use.push(k.use[0]),
    k=>k.use[0].stage='other',
    k=>k.use[0].id='../foo'
  ]){
    const broken=structuredClone(key)
    inject(broken)
    assert.throws(()=>allocation(broken))
  }
})
test('二者の採点が割れた観点は未判定として残す。根拠不足・採点漏れは拒否',()=>{
  const a={x:{marks:'0011111111',basis:'入力例と期待結果の組がない'}}
  const b={x:{marks:'01?1111111',basis:'例は確認、手順の優先順位は不明'}}
  assert.deepEqual(combineMarks(['x'],[a,b]).x,{marks:'0??1111111',pass:7,fail:1,pending:2})
  for(const bad of [{}, {x:{...a.x,basis:'  '}},{x:{...a.x,marks:'1'.repeat(11)}},{x:{...a.x,marks:1111111111}}])
    assert.throws(()=>combineMarks(['x'],[a,bad]))
  assert.throws(()=>combineMarks(['x'],[a]))
})

test('匿名の作成12組・補足2件・利用18件を原記録から再計算。人間承認は付与しない',()=>{
  const result=study()
  assert.deepEqual(result,saved('results'))
  assert.equal(result.samples,18)
  assert.equal(result.finalHash,'8daf407e51c300f622a922cd3708007176a45013e09f463117871c73ee7a74ba')
  assert.equal(result.inputs.packetHash,'15e97bd68202881df9e198c10a5928025cbfe6cbc02836b77ec296b571485bb6')
  assert.deepEqual(result.results.map(g=>[g.guide,g.stage,g.exact,g.writing?.pass??null,g.reasoning.pass]),[
    ['none','initial',3,null,29],['none','revised',3,null,30],
    ['anthropic','initial',3,27,30],['anthropic','revised',3,30,30],
    ['aise','initial',3,29,29],['aise','revised',3,30,30]
  ])
  assert.equal(result.withinLengthLimits,true)
  assert.equal(result.sizes.length,12)
  assert.equal(result.supplements.length,2)
  assert.equal(result.results.length,6)
  assert.equal(result.inputs.checked,25)
  assert.equal(result.inputs.requiresOfficial,7)
  for(const r of result.results){
    assert.equal(r.trials.length,3)
    assert.equal(r.reasoning.pass+r.reasoning.fail+r.reasoning.pending,30)
    assert.equal(r.writing===null,r.arm==='N')
    assert.ok(r.trials.every(t=>t.humanReview===null))
  }
  assert.equal(result.publicationApproved,false)
})
test('試行の原本・別の作成指針・補足を混ぜて検算できない',async()=>{
  const {inputAudit,seals}=await import('../tools/comparison-v11.mjs')
  const {key,freeze}=seals()
  const edited=structuredClone(key)
  const {X,Y}=edited.arms
  edited.arms.X=Y
  edited.arms.Y=X
  assert.throws(()=>inputAudit(edited,freeze))
  assert.throws(()=>inputAudit(key,freeze,new URL('../README.md',import.meta.url)))
})
test('今回のCodex CLIの検出は対象版と実行ファイルを照合し、未信頼と明記する',async()=>{
  const {readFileSync}=await import('node:fs')
  const {digest}=await import('../src/policy.mjs')
  const release='0.11.0' // 保管した比較時の検出版
  const discovery=saved('discovery')
  assert.equal(discovery.release,release)
  for(const k of ['policy','hook'])
    assert.equal(discovery[k+'Runtime'],digest(readFileSync(new URL('../src/'+k+'.mjs',import.meta.url))))
  assert.equal(discovery.trials.length,3)
  assert.ok(discovery.trials.every(r=>r.configured===false&&r.complete===true&&r.discoveryOk===true&&new Set(r.skills).size===15))
})

test('独立採点の5組に正しい資料を各1回だけ渡し、採点表の別版や重複を拒否',async()=>{
  const {reviewAudit}=await import('../tools/comparison-v11.mjs')
  const key=saved('key'),packets=saved('review-inputs')
  assert.deepEqual(reviewAudit(key,packets),{pairs:5,artifacts:30})
  for(const edit of [
    p=>p.grade1=p.grade2,
    p=>p.grade1['criteria.txt']=p.reason2['criteria.txt'],
    p=>delete p.reason3['criteria.txt'],
    p=>p.reason2[Object.keys(p.reason2).find(k=>k!=='criteria.txt')]='0'.repeat(64)
  ]){
    const altered=structuredClone(packets)
    edit(altered)
    assert.throws(()=>reviewAudit(key,altered))
  }
})

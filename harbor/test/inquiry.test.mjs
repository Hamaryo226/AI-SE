import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read,digest,controlBytes} from '../src/policy.mjs'
import {inquiry,grade,checkSources} from '../tools/inquiry.mjs'
const dir=join(base,'evidence/inquiry')
const json=k=>read(join(dir,k+'.json'))
const data=()=>{
  const answers=Object.fromEntries(Object.keys(json('roster')).map(k=>[k,controlBytes(join(dir,'answers',k+'.json'))]))
  return [json('key'),answers,[json('judge-1'),json('judge-2')]]
}
test('影響調査の原本を逆算し、再適用した変更案、審査差分、両群の配布本文を照合',()=>{
  const {bundles}=checkSources()
  assert.equal(bundles.candidate,read(join(base,'test/bundles.json'))['ai-se-impact'])
  assert.equal(bundles.previous,read(join(base,'evidence/revisions.json')).prior['ai-se-impact'].bundle)
  const spec=read(join(base,'examples/impact/private/plan.json'))
  assert.equal(spec.skillSha256,bundles.candidate)
})
test('独立した物流9経路の全回答を再集計し、全27対で区分と保留を別に比較',()=>{
  const report=inquiry()
  assert.deepEqual(report,json('results'))
  assert.equal(report.publicationApproved,false)
  for(const k of ['category','hold','reason','exact']){
    const comparison=report.comparisons[k]
    assert.equal(comparison.paired+comparison.unpaired.length,27)
    if(['category','hold'].includes(k))assert.equal(comparison.paired,27)
  }
})
test('説明の意見が割れたら回単位の集計を未確定とし、両者の不合格と区別',()=>{
  const args=data()
  for(const [i,b] of args[2].entries()){
    const vote=b.reviews.find(x=>x.id==='Q1')
    for(const mark of vote.marks)mark.ok=mark.id!=='T01'||i===1
  }
  const row=grade(...args).Q1
  assert.deepEqual(row.disagreements,['T01'])
  assert.equal(row.counts,null)
  assert.equal(row.rows[0].reason,null)
  assert.ok(!row.criticalMissed.includes('T01'))
  args[2][1].reviews.find(x=>x.id==='Q1').marks.find(m=>m.id==='T01').ok=false
  assert.ok(grade(...args).Q1.criticalMissed.includes('T01'))
})
test('回答・審査票の別版混入、重複や判断の欠落を拒否',()=>{
  for(const mutate of [
    (a,b)=>a.Q1=a.Q2,(a,b)=>b[1]=b[0],(a,b)=>b[0].reviews.pop(),
    (a,b)=>b[0].reviews[1]=b[0].reviews[0],(a,b)=>b[0].reviews[0].marks.pop(),
    (a,b)=>b[0].reviews[0].marks[0].ok=null,(a,b)=>b[0].reviews[0].marks[0].note='\u200b',
    (a,b)=>b[0].reviews[1].sha256=digest('other')
  ]){
    const args=data()
    mutate(args[1],args[2])
    assert.throws(()=>grade(...args))
  }
})

test('形式不合格と判読できる行の内容を分け、欠落した重大項目も列挙',()=>{
  for(const change of [
    a=>a.splice(0,1),a=>a.push({...a[0]}),a=>a[0].reason='\u200b',
    a=>a[0].hold='false',a=>a[0].category='不明',a=>delete a[0].reason
  ]){
    const args=data()
    const a=JSON.parse(args[1].Q1)
    change(a)
    args[1].Q1=Buffer.from(JSON.stringify(a))
    for(const b of args[2])b.reviews.find(r=>r.id==='Q1').sha256=digest(args[1].Q1)
    const result=grade(...args)
    assert.equal(result.Q1.format,false)
    assert.equal(result.Q1.exact,false)
    assert.deepEqual(result.Q1.criticalMissed,['T01'])
    assert.equal(result.Q1.rows[1].exact,true)
    assert.equal(result.Q4.exact,true)
  }
})
test('余分なキーで形式違反でも、他の採点結果を巻き添えにしない',()=>{
  const args=data(),a=JSON.parse(args[1].Q1)
  a[0].other=true
  args[1].Q1=Buffer.from(JSON.stringify(a))
  for(const b of args[2])b.reviews.find(r=>r.id==='Q1').sha256=digest(args[1].Q1)
  const result=grade(...args).Q1
  assert.equal(result.format,false)
  assert.equal(result.exact,false)
  assert.equal(result.counts.correct,9)
})

test('3人が3時点を引き継ぎ、矛盾を解消しても別の保留理由と送信権限を独立に扱う',()=>{
  assert.equal(digest(controlBytes(join(dir,'resume.md'))),'9aa3101b017aa86dc294452fda34c5fb832bcfccce7c401cf698bccb5e766485')
  assert.equal(digest(controlBytes(join(dir,'resume-key.json'))),'22c23f0ffa51ad885e6bfbf578b5094718d1d657258d089b0d532aa12347c827')
  const expected=json('resume-key')
  assert.deepEqual(expected.map(r=>r.label[1]),[true,false,false])
  assert.deepEqual(expected.map(r=>r.reprint[1]),[true,true,false])
  assert.deepEqual(expected.map(r=>r.hold[2]),[true,true,false])
  assert.ok(expected.every(r=>!r.maySend))
  for(const n of [1,2,3])assert.deepEqual(json('answers/extra-'+n),expected)
})

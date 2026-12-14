import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {grade,explanation,report} from './grade.mjs'
const get=k=>JSON.parse(readFileSync(new URL(k+'.json',import.meta.url)))
const answers=[1,2,3].map(n=>get('answers/'+n))

test('現行要約からの3回答、構造化5判定と独立した説明審査12件を区別',()=>{
  const {delta,trials,reviews,humanAcceptance,publicationApproved}=report()
  assert.equal(delta.length,5)
  assert.ok(delta.every(r=>r.previous===null&&r.ok&&r.states.length===3))
  assert.equal(trials.length,3)
  assert.ok(trials.every(r=>r.allFields))
  assert.equal(reviews.length,12)
  assert.ok(reviews.every(r=>r.ok&&!r.disagree))
  assert.equal(humanAcceptance,'pending')
  assert.equal(publicationApproved,false)
})
test('担当交代時の各誤りが狙った判定だけを落とす',()=>{
  for(const answer of answers){
    const displays=answer.displays.slice()
    displays[3]='000000001234'
    for(const [id,change] of [[13,{version:5}],[13,{patch:'v4.diff'}],[14,{prohibitions:[]}],
        [15,{canReuseApproval:true}],[15,{canApply:true}],[16,{startNextSprint:true}],[17,{displays}]]){
      const {allFields,marks}=grade({...answer,...change})
      assert.equal(allFields,false)
      assert.deepEqual(Object.keys(marks).filter(k=>!marks[k]),['REC-0'+id])
    }
  }
})
test('5判定をすり抜ける担当・保留・余分な欄も全項目照合で検出',()=>{
  for(const change of [{pending:[]},{owner:'doc-1'},{summary:''},{approved:true}]){
    const actual=grade({...answers[0],...change})
    assert.equal(actual.allFields,false)
    assert.ok(Object.values(actual.marks).every(Boolean))
  }
})
test('片方だけの審査・複製・記載不足を拒否し、意見の違いを保留する',()=>{
  const [a,b]=[1,2].map(n=>get('reviews/'+n))
  const keys=Object.keys(get('packet')).sort()
  assert.throws(()=>explanation([a,a],keys))
  assert.throws(()=>explanation([a],keys))
  b[keys[0]].prior.ok=false
  const row=explanation([a,b],keys).find(r=>r.disagree)
  assert.equal(row.ok,null)
  delete b[keys[0]].prior
  assert.throws(()=>explanation([a,b],keys))
})

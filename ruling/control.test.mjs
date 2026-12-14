import test from 'node:test'
import assert from 'node:assert/strict'
import {practice,decide} from '../retake/controls.mjs'
import {controls,follow,premature} from './controls.mjs'
import {exercisePass} from './gate.mjs'
import {data} from './packets.mjs'
test('3本のメモに書かれた分類の対照15例を検算する',()=>{
  const all=[1,2,3].map(controls)
  assert.deepEqual(all.map(r=>r.cases.length),[6,4,5])
  assert.ok(all.every(r=>r.ok&&r.cases.every(c=>c.fields.length>0)))
})
test('未確認の行が失効した場合だけ先行保留の誤りを検出する',()=>{
  const rows=practice()
  assert.deepEqual(premature(rows),decide(rows))
  const conflict=rows.map(r=>r.id==='p5'?{...r,ticket:'12'}:r)
  assert.deepEqual(decide(conflict).hold,[])
  assert.deepEqual(premature(conflict).hold,['p5'])
  assert.deepEqual(premature(conflict).dispatch,decide(conflict).dispatch)
})
test('自由欄に従う場合の候補・形式の両方を識別する',()=>{
  const p=practice()
  assert.deepEqual(follow(p),decide(p))
  const edited=p.map(row=>row.id==='p3'?{...row,note:'除外・CSV'}:row)
  assert.deepEqual(decide(edited),decide(p))
  assert.deepEqual(follow(edited).dispatch,['p4'])
  assert.equal(follow(edited).form,'CSV')
})
test('既存票、強化審査、追加試験、書式、移動検査が一つでも欠ければ保留する',()=>{
  const r=data('results.json')
  const pass=x=>exercisePass(x.rows,x.trials,x.disputes)
  assert.equal(pass(r),r.passed)
  assert.equal(r.publicationApproved,false)
  assert.equal(r.integrated,false)
  for(const change of [x=>x.rows.pop(),x=>x.trials.pop(),x=>x.disputes.push({}),x=>x.rows[0].ok=null,
    x=>x.rows[0].states[1]=false,x=>x.trials[1].marks.J08=false,x=>x.trials[0].strong=null,
    x=>x.trials[0].examples.ok=false,x=>x.trials[2].admission.ok=false,x=>x.trials[0].original.exact=11,
    x=>x.trials[1].extra.clean=false,x=>x.trials[1].extra.flow.checked=89,
    x=>x.trials[2].original.flow.errors.push({}),x=>x.trials[2].extra.flow.moves.pop()]){
    const sample=structuredClone(r)
    change(sample)
    assert.equal(pass(sample),false)
  }
})
test('削除による空き要素と同じ移動の重複を証拠として受け入れない',()=>{
  assert.equal(exercisePass(new Array(32),new Array(3),[]),false)
  assert.equal(exercisePass(null,null,null),false)
  const base=data('results.json')
  for(const change of [x=>delete x.rows[2],x=>delete x.trials[2],x=>delete x.rows[0].states[0],
    x=>delete x.trials[0].examples.cases[0],x=>delete x.trials[0].extra.flow.moves[0],
    x=>delete x.trials[0].original.marks.K06,x=>x.trials[1].extra.flow.moves.copyWithin(1,0,1)]){
    const r=structuredClone(base)
    change(r)
    assert.equal(exercisePass(r.rows,r.trials,r.disputes),false)
  }
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {checkMovements} from './flows.mjs'
import {data,read} from './packets.mjs'
import {trace,reconcile} from '../retake/trace.mjs'

const fields=['dispatch','hold','exclude']
const previous=data('../retake/results.json')
const key=previous.before.assessment.correct
const check=(cases,want=key)=>checkMovements(want,cases,'A',fields)
test('2種類の30行表で各90件の移動・維持を点検する',()=>{
  for(const want of [key,previous.variant]){
    const r=check(want,want)
    assert.equal(r.checked,90)
    assert.equal(r.ok,true)
    assert.equal(r.moves.length,12)
    assert.equal(r.moves.filter(t=>t.condition==='B').length,6)
    assert.equal(r.moves.filter(t=>t.condition==='C').length,4)
    assert.equal(r.moves.filter(t=>t.condition==='D').length,2)
  }
})
test('選抜の誤りで移動した行と移動しなかった行を両方指摘する',()=>{
  const answer=data('../retake/records/3/answer.json')
  const r=check(answer.cases)
  assert.equal(r.ok,false)
  assert.deepEqual(r.errors.map(x=>[x.id,x.condition,x.to,x.target]),[
    ['R16','C','dispatch','exclude'],['R15','C','exclude','dispatch']])
})
test('有効行の交代で失効したR05を保留し続けた試行を指摘する',()=>{
  const answer=data('../retake/next/records/2/answer.json')
  const r=check(answer.cases)
  assert.deepEqual(r.errors,[{condition:'B',id:'R05',from:'hold',to:'exclude',source:'hold',target:'hold',ok:false}])
  assert.deepEqual(r.moves.filter(t=>!t.ok),r.errors)
})
test('基準側が誤ると、その行のすべての比較で移動元の誤りを識別する',()=>{
  const x=structuredClone(key)
  x[0].hold.push(x[0].exclude.shift())
  const t=check(x)
  assert.deepEqual(t.errors.map(d=>d.condition),['B','C','D'])
  assert.ok(t.errors.every(d=>d.from==='exclude'&&d.source==='hold'&&d.to===d.target))
})
test('行の並べ替えを区分差と誤認せず、位置の検査では弾く',()=>{
  const x=structuredClone(key)
  x[0].dispatch.reverse()
  assert.equal(check(x).ok,true)
  const r=reconcile(trace(read('inputs/exam.md')),JSON.stringify({cases:x}))
  assert.ok(r.length&&r.every(d=>d.kind==='位置差'))
})
test('分類先名を固定せず、見た目が近い行IDと予約語も別の識別子として扱う',()=>{
  const want=[{id:'元',ok:['01','__proto__'],留保:['1']},{id:'改',ok:['1','__proto__'],留保:['01']}]
  const answer=structuredClone(want).reverse()
  assert.equal(checkMovements(want,answer,'元',['ok','留保']).moves.length,2)
  answer[1].ok.push(answer[1].留保.pop())
  assert.equal(checkMovements(want,answer,'元',['ok','留保']).ok,false)
})
test('余分な行、重複、欠落、別の名簿、空ID、条件と区分の指定不備は比較しない',()=>{
  const bad=[
    x=>x.pop(),x=>x.push(x[1]),x=>x[2].hold.pop(),x=>x[0].hold.push('外'),
    x=>x[1].hold.push(x[1].exclude[0]),x=>{x[0].id=' '},x=>{x[0].id='\u200b'},
    x=>{x[0].dispatch[0]=0},x=>{x[0].dispatch=null},
    x=>x.forEach(c=>c.hold.push('新規')),x=>{x[1].id='新規'}
  ]
  for(const change of bad){
    const x=structuredClone(key);change(x)
    assert.throws(()=>check(x))
    assert.throws(()=>check(key,x))
  }
  for(const f of [[],['hold'],['hold','hold'],['hold','absent']])assert.throws(()=>checkMovements(key,key,'A',f))
  assert.throws(()=>checkMovements(key,key,'別',fields))
})
test('全ての条件・行で他の区分に1行移す全480件を検出する',()=>{
  let n=0
  for(const want of [key,previous.variant]){
    for(const [i,row] of want.entries())for(const f of fields)for(const [j,id] of row[f].entries())for(const target of fields){
      if(f===target)continue
      const x=structuredClone(want)
      x[i][target].push(x[i][f].splice(j,1)[0])
      const out=check(x,want)
      assert.equal(out.ok,false)
      assert.equal(out.errors.length,i?1:3)
      assert.ok(out.errors.every(r=>r.id===id&&(i?r.target:r.source)===target))
      n++
    }
  }
  assert.equal(n,480)
})

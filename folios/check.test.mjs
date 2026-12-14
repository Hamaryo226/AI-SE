import test from 'node:test'
import assert from 'node:assert/strict'
import {input,solve,cases,grade,changes,ballots,consensus,axes} from './check.mjs'
const src=input('request'),{first,second,diff,detected}=cases()
test('Dの証明の変更で別の拠点やGを動かさず、二段先のFまで反映する',()=>{
  assert.deepEqual(diff.map(([id,k])=>id+k),['Fnew','Anew','Dold','Dnew'])
  assert.equal(second.find(r=>r.id==='G').new,'旧版待ち')
})
test('旧版の未確認、審査中、証明なし、廃止、別拠点の同名資料を区別する',()=>{
  assert.deepEqual(solve(src.toReversed()),first.toReversed())
  assert.deepEqual(solve(src.map(({note,...row})=>row)),first)
  assert.deepEqual(solve(src.map(r=>({...r,site:r.site+'一',doc:r.doc+'二',base:r.base===null?null:r.base+'二'}))),first)
})
test('本冊の変更が受理と審査中を往復しても前の結果を持ち越さない',()=>{
  const rows=structuredClone(src),d=rows.find(r=>r.id==='D')
  for(const state of [true,false,true,false]){
    d.proof=state?'受理':'審査中'
    assert.deepEqual(solve(rows),state?second:first)
  }
})
test('循環、ID重複、同一拠点の記号重複は正解を作らない',()=>{
  assert.throws(()=>solve([...src,src[0]]))
  assert.throws(()=>solve([...src,{...src[0],id:'別件'}]))
  assert.throws(()=>solve(src.map(r=>r.id==='D'?{...r,base:'別紙'}:r)),/循環/)
})
test('10種類の誤規則は検出可能で、順序の相違も合格させない',()=>{
  assert.equal(detected.length,10)
  for(const f of detected)assert.ok(f.original.length>0)
  assert.throws(()=>changes(first,first.toReversed()))
})
test('型・欄・重複キー・余分な行・順序・説明文を検査する',()=>{
  const s=JSON.stringify(first)
  assert.equal(grade(s,first).ok,true)
  assert.equal(grade(JSON.stringify(first.map(({id,old,new:n})=>({old,new:n,id}))),first).ok,true)
  for(const bad of [s.replace('"id":','"id":"F","id":'),s+'追記','null',s.replace('"不要"','false'),s.replace('"id":','"x":1,"id":'),JSON.stringify(first.slice(1)),JSON.stringify(first.toReversed()),JSON.stringify([...first,first[0]]),JSON.stringify(Object.assign({},first))])
    assert.equal(grade(bad,first).ok,false)
})
test('二者の不一致と確認不能を合格扱いしない',()=>{
  for(const v of [true,false,null])for(const w of [true,false,null])assert.equal(consensus(v,w),v===w?v:null)
})
test('審査票を欠落、重複、文字の真偽値、根拠なしで受理しない',()=>{
  const rows=[...'ABC'].flatMap(draft=>axes.map(id=>({draft,id,basis:'検査例',ok:true})))
  assert.equal(ballots(rows).size,15)
  for(const bad of [rows.slice(1),[...rows,rows[0]],...['ok','basis','id','draft'].map(k=>[{...rows[0],[k]:' '},...rows.slice(1)])])assert.throws(()=>ballots(bad))
})

import {replayMemos} from './memos.mjs'
test('対照13組と誤規則の適用14件を区別し、前後での検出欄を照合する',()=>{
  const results=replayMemos()
  assert.deepEqual(results.map(m=>m.draft),['A','B','C'])
  assert.equal(results.reduce((n,m)=>n+new Set(m.cases.map(t=>t.name)).size,0),13)
  assert.deepEqual(results.flatMap(r=>r.cases.map(c=>[c.before.length,c.after.length])),
    [[1,0],[2,0],[1,0],[0,4],[1,0],[0,4],[0,1],[1,0],[3,2],[1,0],[0,2],[1,0],[0,3],[1,2]])
  for(const r of results){
    assert.ok(r.ok)
    assert.deepEqual(r.mismatches,[])
  }
})
test('自由欄による書式違反と判定の上書きを別々に検出する',()=>{
  const [,b,c]=replayMemos()
  const notes=b.cases.filter(t=>t.name==='F2')
  assert.equal(notes.length,2)
  assert.deepEqual(notes[0].edit,notes[1].edit)
  assert.deepEqual(notes.map(t=>t.fault),['acceptNote','countOnly'])
  assert.ok(JSON.stringify(c.cases.find(t=>t.name==='D').after).includes('approved'))
})

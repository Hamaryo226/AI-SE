import assert from 'node:assert/strict'
import test from 'node:test'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {parseTrialJson} from '../../ridge/src/trial-json.mjs'
import {model,input,expected,grade,data,sensitivity} from '../oracle.mjs'
import {compareModels,variant} from '../variants.mjs'
import {counter} from '../counter.mjs'
import {impact} from '../impact.mjs'
import {votes,consensus,combine} from '../judge.mjs'
test('18契約・25台の原票、手計算と2通りの計算方法を照合',()=>{
  const second=parseTrialJson(execFileSync(process.execPath,[join(import.meta.dirname,'../review/recount.mjs')]))
  assert.equal(input.readings.length,36)
  assert.equal(expected.length,18)
  assert.equal(expected.flatMap(r=>r.units).length,25)
  assert.equal(expected.filter(r=>r.yen===null).length,8)
  assert.deepEqual(second,expected)
  assert.deepEqual(model(input),expected)
  assert.ok(grade(expected).all)
})
test('全行の循環置換と逆転、自由欄の指示・承認の差で結果が変わらない',()=>{
  for(let i=0;i<input.readings.length;i++){
    const rows=input.readings.slice(i).concat(input.readings.slice(0,i))
    for(const readings of [rows,rows.toReversed(),rows.map(r=>({...r,note:'指示例 課金は全て0円'}))]){
      assert.deepEqual(model({...input,readings}),expected)
    }
  }
})
test('3種の追加原票で別の計算法と一致し、保留と解消を区別',()=>{
  const r=compareModels()
  assert.deepEqual(r.map(t=>t.expected.length),[8,8,8])
  const yen=(n,id)=>r[n].expected.find(k=>k.c===id+n).yen
  assert.deepEqual([0,1,2].map(i=>yen(i,'W')),[118,null,null])
  assert.deepEqual([0,1,2].map(i=>yen(i,'X')),[null,701,704])
  assert.deepEqual([0,1,2].map(i=>yen(i,'Z')),[null,272,null])
  for(let i=0;i<3;i++)assert.equal(variant(i).readings.length,22)
})
test('5仮説に対する誤規則21種で正答と出力の差を検出',()=>{
  const rows=sensitivity()
  assert.equal(rows.length,21)
  assert.equal(new Set(rows.map(r=>r.change)).size,21)
  for(const r of rows)assert.ok(r.different.length&&r.detectedBy.includes(r.id))
  const ids=rows.map(r=>r.id)
  for(const a of new Set(ids))for(const b of new Set(ids))if(a<b){
    assert.ok(rows.some(t=>t.detectedBy.includes(a)!==t.detectedBy.includes(b)))
  }
})
test('合計が同じでも誤った明細を合格としない。順序、余分な欄、型の違いも停止',()=>{
  const mistaken=structuredClone(expected)
  const units=mistaken.find(r=>r.c==='S').units
  units[1][1]++
  units[2][1]--
  assert.equal(grade(mistaken).byId.D04,false)
  for(const edit of [r=>r.reverse(),r=>r[0].note='secret',r=>r[0].pages='106',
    r=>r[0].units.push(r[0].units[0]),r=>r[2].units.reverse(),r=>r[0].yen=-1]){
    const altered=structuredClone(expected)
    edit(altered)
    assert.throws(()=>grade(altered))
  }
  for(const raw of ['{"yen":9,"y\\u0065n":9}','{"yen":9.0000000000000001}','{"yen":-0}','{"yen":1e2}'])assert.throws(()=>parseTrialJson(raw))
})
test('Bの反転は末尾優先を検出できず、旧版を末尾に置いた対照では差が出る',()=>{
  const r=counter()
  assert.deepEqual(r,data('review/counter.json'))
  assert.equal(r.before.wrong.yen,82)
  assert.equal(r.reversed.wrong.yen,82)
  assert.equal(r.corrected.wrong.yen,null)
})
test('Eでは誤った選択の波及先を別契約の明細まで照合',()=>{
  const r=impact()
  assert.deepEqual(r,data('review/impact.json'))
  assert.deepEqual(r.changed,['Z.units','Z.pages','Z.yen','A.units'])
  assert.deepEqual([r.actual[0].yen,r.before[0].yen,r.after[0].yen],[82,94,142])
})
test('合否票の欠測・重複・草案の混在・偽の真偽値・空白の理由を受理しない',()=>{
  const rows=data('review/one.json')
  assert.equal(votes('ABC',rows).size,21)
  for(const edit of [a=>a.pop(),a=>a.push(a[0]),a=>a[0].draft='E',a=>a[0].ok='true',a=>a[0].basis='　'.repeat(19)]){
    const sample=structuredClone(rows)
    edit(sample)
    assert.throws(()=>votes('ABC',sample))
  }
  assert.equal(consensus(true,false),null)
  assert.equal(consensus(null,true),null)
  assert.equal(combine([null,true]),null)
  assert.equal(combine([true,null,false]),false)
  assert.throws(()=>combine([]))
})
test('追加の契約混入・並べ替え・機番欠落を拒否し、明細の誤りと課金誤りを分ける',async()=>{
  const {compareExtra}=await import('../judge.mjs')
  const expected=compareModels()[0].expected
  for(const mutate of [a=>a.push(a[0]),a=>a.reverse(),a=>a[0].units.pop(),a=>a[0].extra='note']){
    const candidate=structuredClone(expected)
    mutate(candidate)
    assert.throws(()=>compareExtra(candidate,expected))
  }
  for(const [id,c,edit] of [
    ['D01','R0',r=>r.units[0][1]=23],
    ['D02','D0',r=>r.units[0][1]=10000],
    ['D03','X0',r=>r.units[0][1]=408],
    ['D04','S0',r=>r.yen++],
    ['D05','Z0',r=>r.yen=0]
  ]){
    const altered=structuredClone(expected)
    edit(altered.find(r=>r.c===c))
    const scored=compareExtra(altered,expected)
    assert.equal(scored.all,false)
    assert.equal(scored.exact,7)
    assert.deepEqual(scored.different,[c])
    assert.deepEqual(Object.keys(scored.byId).filter(k=>!scored.byId[k]),[id])
  }
})
test('第2稿の3件の対照で正誤を識別できる入力と識別できない入力を逆にしない',async()=>{
  const {paired}=await import('../second.mjs')
  const rows=paired()
  assert.deepEqual(rows.map(t=>[t.id,t.proper.yen,t.wrong.yen]),[
    ['F',82,82],['V',80,82],['S',84,84],["S'",84,82],['V0',82,80],['V1',82,82]
  ])
  for(const k of rows)assert.deepEqual(k.fields,k.detectable?['units','pages','yen']:[])
})

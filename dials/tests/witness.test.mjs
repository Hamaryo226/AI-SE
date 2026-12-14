import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {witness} from '../witness.mjs'

const value=(refs,unit,pages,yen)=>({refs,unit,pages,yen})

test('同じメモから6件の対照を再現できる',()=>{
  const cases=witness()
  assert.deepEqual(JSON.parse(JSON.stringify(cases)),witness())
  assert.deepEqual(cases.map(c=>[c.draft,c.id,c.line,c.detected]),[
    ['D','V1',45,true],['D','V2',46,true],['E','D2',44,true],
    ['E','D3',45,true],['F','A1',40,true],['F','A2',41,true]
  ])
  for(const c of cases){
    for(const result of [c.before,c.after].filter(Boolean)){
      assert.deepEqual(result.difference,result.detected?['unit','pages','yen']:[])
    }
  }
})

test('D 末尾採用の誤りは移動前のみ判別できる。重複の片方を採っても枚数は変わらない',()=>{
  const [v1,v2]=witness()
  assert.equal(v2.change,'S7 を先頭に移動')
  assert.deepEqual(v1.before,v2.before)
  assert.deepEqual(v2.before.proper,value(['S2','S6'],100,153,87))
  assert.deepEqual(v2.before.wrong,value(['S7'],97,150,80))
  assert.deepEqual(v2.after.order,[['S7',9],['S2',10],['S6',10]])
  assert.deepEqual(v2.after.proper,v2.before.proper)
  assert.deepEqual(v2.after.wrong,value(['S6'],100,153,87))
  assert.deepEqual([v2.before.detected,v2.after.detected],[true,false])
})

test('E 版を文字列で比べると9が10に勝つ。末尾採用では交換後に版2を採る',()=>{
  const [,,d2,d3]=witness()
  assert.equal(d2.fault,'版の文字列比較')
  assert.deepEqual(d2.before.proper,value(['A04','A05'],75,151,82))
  assert.deepEqual(d2.before.wrong,value(['A07'],80,156,94))
  assert.deepEqual(d3.before,d2.before)
  assert.deepEqual(d3.after.order,[['A07',9],['A04',10],['A05',10],['A01',2]])
  assert.deepEqual(d3.after.proper,d2.before.proper)
  assert.deepEqual(d3.after.wrong,value(['A01'],100,176,142))
  assert.deepEqual([d3.before.detected,d3.after.detected],[true,true])
})

test('F 版だけを上げる場合と位置だけを交換する場合で正誤が逆になる',()=>{
  const [a1,a2]=witness().slice(-2)
  const first=value(['01'],100,151,82),second=value(['02'],20,71,0)
  assert.deepEqual(a1.before,a2.before)
  assert.deepEqual(a1.before.order,[['01',10],['02',9]])
  assert.deepEqual(a1.before.proper,first)
  assert.deepEqual(a1.before.wrong,first)
  assert.deepEqual(a1.after.order,[['01',10],['02',11]])
  assert.deepEqual(a2.after.order,[['02',9],['01',10]])
  assert.deepEqual([a1.after.proper,a1.after.wrong],[second,first])
  assert.deepEqual([a2.after.proper,a2.after.wrong],[first,second])
  for(const c of [a1,a2])assert.deepEqual([c.before.detected,c.after.detected],[false,true])
})

test('入力行、誤規則の説明、料金の改変は記録を上書きせず検出する',t=>{
  const read=fs.readFileSync
  let draft,from,to
  t.mock.method(fs,'readFileSync',(file,...args)=>{
    const data=read(file,...args)
    if(!String(file).endsWith('/records/'+draft+'/memo.md'))return data
    return Buffer.from(data.toString().replace(from,to))
  })
  for([draft,from,to] of [['D','"b":107','"b":110'],['E','版を文字列で','版を数値で'],['F','計71枚0円','計71枚1円']]){
    assert.throws(witness,/改訂時の記録と一致しません/)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {check,checkIssues,classify,observations,compareRows} from './check.mjs'

test('監査25件と基準版の試験記録を照合し、T30を合格扱いしない',()=>{
  const result=check()
  assert.deepEqual(result.priorities,{P1:8,P2:15,P3:2})
  assert.equal(result.conditions,36)
  assert.equal(result.membership.T30.stopAll,'未確認')
  assert.deepEqual(result.membership.T30.separateDispatchModel,
    {normalTenants:2,normalRows:5,rejected:'WRONG_OWNER',mockReceipts:0})
  assert.equal(result.humanAcceptance,'pending')
})
test('指摘IDの重複・脱落・優先度変更を拒否する',()=>{
  const text=readFileSync(new URL('response.md',import.meta.url),'utf8')
  for(const bad of ['A-02 | P1','削除','A-01 | P3'])
    assert.throws(()=>checkIssues(text.replace('A-01 | P1',bad)))
})
test('各観測を一つずつ失敗・欠測に変え、親が合格候補にならないことを確かめる',()=>{
  for(const [id,conditions] of Object.entries(observations)){
    const ok=conditions.map(()=>true)
    assert.equal(classify(id,ok),'合格候補')
    assert.equal(classify(id,ok.slice(1)),'未確認')
    for(const i of conditions.keys()){
      assert.equal(classify(id,ok.with(i,false)),'不合格')
      assert.equal(classify(id,ok.with(i,null)),'未確認')
      const sparse=ok.slice()
      delete sparse[i]
      assert.equal(classify(id,sparse),'未確認')
    }
  }
})
test('候補件数が同じでも法人違い、保留本文の混入、番号欠落を拒否する',()=>{
  const expected=[{tenant:'A',memberId:'000100000000',state:'HOLD',reason:'ID_MAP_REQUIRED'}]
  for(const bad of [{tenant:'B'},{record:'000000000000000000'},{memberId:'100000000'}])
    assert.throws(()=>compareRows([{...expected[0],...bad}],expected))
})
test('30日16時間の稼働率を丸める前に判定する',()=>{
  const minutes=30*16*60
  const meets=down=>1000*(minutes-down)>=999*minutes
  assert.equal(meets(28),true)
  assert.equal(meets(29),false)
})

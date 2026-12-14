import test from 'node:test'
import assert from 'node:assert/strict'
import {read} from '../../governed/src/policy.mjs'
import {plan} from '../plan.mjs'

test('N1 固定で時刻の組合せを総当たりし、旧判定・改訂判定・差分を別表と照合',()=>{
  const fixture=read(new URL('../example/input.json',import.meta.url))
  const times=[null,'2027-03-31T23:59:59.999+09:00','2027-03-31T08:00:00-07:00','2027-04-01T00:00:00+09:00','2027-03-31T15:00:00.001Z']
  const rows=[],expected=[]
  for(const tenant of ['A','B'])for(const route of ['statement','export'])
  for(const state of ['final','unknown','pending','correction'])for(const hasOld of [true,false])
  for(const acceptedAt of times)for(const issuedAt of times)for(const originalAt of times){
    const n=String(rows.length+1),legacy=hasOld?n.padStart(8,'0'):null,current=n.padStart(12,'0')
    rows.push({id:'ROW-'+n,tenant,route,state,acceptedAt,issuedAt,originalAt,legacy,current})
    const prior=state==='final'?'keep':state==='unknown'||!legacy?'hold':'old'
    const target=tenant==='A'&&route==='statement'&&['pending','correction'].includes(state)
    const idx=times.indexOf(state==='pending'?acceptedAt:originalAt)
    const outcome=target?['hold',prior,'new','new','new'][idx]:prior
    expected.push([prior,outcome,prior!==outcome,({old:legacy,new:current})[outcome]??null])
  }
  assert.equal(rows.length,4000)
  const result=plan({...fixture,rows})
  assert.deepEqual(result.rows.map(r=>[r.before,r.decision,r.changed,r.display]),expected)
  assert.equal(new Set(result.rows.map(r=>r.evidence)).size,rows.length)
})
test('日付の繰上がり・精度超過・時差不明や過大な時差は曖昧なまま計算しない',()=>{
  for(const t of ['2027-04-31T00:00:00Z','2027-03-31T24:00:00+09:00','2027-03-31T23:59:60Z',
    '2027-03-31T23:59:59.9999+09:00','2027-03-31T15:00:00-00:00','2027-04-01T05:01:00+14:01']){
    const batch=read(new URL('../example/input.json',import.meta.url))
    batch.notice.effectiveAt=t
    assert.throws(()=>plan(batch))
  }
})

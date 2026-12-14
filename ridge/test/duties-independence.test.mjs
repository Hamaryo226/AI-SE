import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate,vocabulary} from '../duties/check.mjs'
import {routes,checkActors} from '../relay/routes.mjs'

const actions={backend:'implement',frontend:'implement',writer:'edit-copy',infrastructure:'edit-local-config',
  'skill-designer':'create-candidate','skill-maintainer':'revise-candidate'}
const entry=(role,operation)=>({role,actor:'named-1',item:'ORIGINAL',operation})
function assigned(role){
  const actors=Object.fromEntries(Object.keys(routes[role]).map(to=>[to,'actor-'+to]))
  actors[role]='named-1'
  checkActors(actors,[role])
  return {actors,senders:[role],items:[{id:'ORIGINAL',owner:'named-1'}]}
}
test('新規の変更計画6種で、分担に出ない既存レビュー担当者も兼任できない',()=>{
  for(const [role,operation] of Object.entries(actions)){
    const spec=assigned(role),rows=[entry(role,operation)]
    for(const id of ['named-1','NAMED-1']){
      assert.equal(evaluate(spec,rows,id).issues[0].code,'INDEPENDENCE_CONFLICT')
    }
    assert.equal(evaluate(spec,rows,'different-1').status,'consistent')
  }
})
test('受け手だけの独立担当も変更予定と照合し、参照のみの候補は妨げない',()=>{
  for(const role of ['qa','reviewer','security','test-designer']){
    const spec=assigned('writer')
    spec.actors[role]='named-1'
    assert.equal(evaluate(spec,[entry('writer','edit-copy')]).status,'hold')
  }
  const reader=assigned('analyst')
  assert.equal(evaluate(reader,[entry('analyst','analyze')],'named-1').status,'consistent')
})
test('1万行上限で全行を検査し、末尾の範囲外操作を見逃さない',()=>{
  const spec=assigned('analyst')
  const assignments=Array.from({length:10000},(_,n)=>({...entry('analyst','read'),item:'ITEM-'+n}))
  spec.items=assignments.map(({item})=>({id:item,owner:'named-1'}))
  assert.equal(evaluate(spec,assignments).checked,10000)
  assignments.at(-1).operation='deploy'
  assert.deepEqual(evaluate(spec,assignments).issues,[{row:10000,code:'OPERATION_OUTSIDE_ROLE'}])
  assert.throws(()=>evaluate(spec,[...assignments,entry('analyst','read')]))
})
test('操作一覧の表示用コピーを書き換えても元の権限は変わらない',()=>{
  const list=vocabulary()
  list.analyst.push('implement')
  assert.equal(evaluate(assigned('analyst'),[entry('analyst','implement')]).status,'hold')
  assert.ok(!vocabulary().qa.includes('implement'))
})
test('納品確認・スキル評価を同じ項目の変更者が兼ねる場合、分担順を問わず保留する',()=>{
  for(const [role,operation] of [['delivery-check','analyze'],['skill-evaluator','evaluate-synthetic']]){
    const spec=assigned('backend')
    Object.assign(spec.actors,assigned(role).actors)
    spec.senders.push(role)
    spec.items.push({id:'OTHER',owner:'another'})
    checkActors(spec.actors,spec.senders)
    const change=entry('backend','implement'),review=entry(role,operation)
    for(const rows of [[change,review],[review,change]]){
      assert.deepEqual(evaluate(spec,rows).issues,[{row:rows.indexOf(review)+1,code:'INDEPENDENCE_CONFLICT'}])
    }
    assert.equal(evaluate(spec,[change,{...review,item:'OTHER'}]).status,'consistent')
    spec.items[0].patch='a'.repeat(64)
    assert.equal(evaluate(spec,[entry('backend','isolated-test'),review]).status,'hold')
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {reconcile} from '../relay/delta.mjs'

const base = 'a'.repeat(64), patch = '0'.repeat(64), other = 'e'.repeat(64)
const line = (id,needs=[]) => ({id,owner:'dev-1',base,patch:null,needs})
const now = plan => structuredClone(plan).map(row => ({...row,outcome:'known'}))
const before = [{...line('A1'),patch}, line('B1'), line('C1',['A1']), line('D1',['C1','B1'])]
const reasons = (result,id) => result.hold.find(row => row.id === id).reasons

test('A07 競合両案を保持し、独立項目だけ確認可。取り下げ後の再照合では全件一致',()=>{
  const rows = now(before), proposal = {...rows[0],owner:'dev-2',patch:other}
  rows.push(proposal)
  const original = structuredClone([before,rows])
  const result = reconcile(before,rows)
  assert.deepEqual(result.inspect,['B1'])
  assert.deepEqual(reasons(result,'A1'),['同一箇所の重複','所有者変更','差分変更'].sort())
  assert.deepEqual(reasons(result,'C1'),['前提が保留'])
  assert.deepEqual(reasons(result,'D1'),['前提が保留'])
  assert.deepEqual([before,rows],original)
  assert.deepEqual(reconcile(before,rows.toReversed()),result)
  assert.deepEqual(reconcile(before,rows.slice(0,-1)),{inspect:['A1','B1','C1','D1'],hold:[]})
})

test('A07 不明と変更を区別し、同一差分の重複や結果不明でも再試行しない',()=>{
  for (const [change,reason] of [
    [{owner:null},'所有者不明'],[{owner:'dev-2'},'所有者変更'],[{base:null},'基準版不明'],
    [{base:other},'基準版変更'],[{patch:null},'差分変更'],[{patch:other},'差分変更'],
    [{needs:null},'前提不明'],[{needs:['X']},'前提変更'],
    [{outcome:'unknown'},'結果不明'],[{outcome:null},'結果不明']
  ]) {
    const rows = now(before)
    Object.assign(rows[0],change)
    const result = reconcile(before,rows)
    assert.deepEqual(result.inspect,['B1'])
    assert.deepEqual(reasons(result,'A1'),[reason])
  }
  const rows = now(before)
  rows.push(rows[0])
  assert.deepEqual(reasons(reconcile(before,rows),'A1'),['同一箇所の重複'])
  rows.pop()
  rows[1].patch = patch
  assert.deepEqual(reconcile(before,rows).inspect,['A1','C1'])
})

test('A07 欠落欄を補完せず、計画外と未着を区別。差分なしでも未取得を同一視しない',()=>{
  for (const [field,reason] of Object.entries({
    owner:'所有者不明',patch:'差分不明',base:'基準版不明',needs:'前提不明',outcome:'結果不明'
  })) {
    const rows = now(before)
    delete rows[1][field]
    const result = reconcile(before,rows)
    assert.deepEqual(reasons(result,'B1'),[reason])
    assert.deepEqual(result.inspect,['A1','C1'])
  }
  const rows = now([...before.slice(1),line('X')])
  const result = reconcile(before,rows)
  assert.deepEqual(result.inspect,['B1'])
  assert.deepEqual(reasons(result,'X'),['計画外'])
  assert.deepEqual(reasons(result,'A1'),['現況なし'])
  assert.equal(reconcile(before,[]).hold.length,4)
})

test('A07 依存順の入替は許容。前提の脱落・差替えで確認対象を広げない',()=>{
  const rows = now(before)
  rows[3].needs.reverse()
  assert.deepEqual(reconcile(before,rows).hold,[])
  rows[3].needs = ['A1','B1']
  assert.deepEqual(reasons(reconcile(before,rows),'D1'),['前提変更'])
  rows[3].needs = []
  rows[0].outcome = 'unknown'
  assert.deepEqual(reconcile(before,rows).inspect,['B1'])
  const dangling = [line('E',['F']),line('G',['E']),line('H')]
  const result = reconcile(dangling,now([...dangling,line('F')]))
  assert.deepEqual(reasons(result,'E'),['前提が計画外'])
  assert.deepEqual(reasons(result,'G'),['前提が保留'])
  assert.deepEqual(result.inspect,['H'])
})

test('A07 循環、自己参照、下流の保留、独立した上流を区別',()=>{
  const plan = [line('A',['B','E']),line('B',['A']),line('C',['A','D']),line('D',['D']),line('E')]
  const result = reconcile(plan,now(plan))
  assert.deepEqual(result.inspect,['E'])
  for (const id of ['A','B','D']) assert.deepEqual(reasons(result,id),['循環参照'])
  assert.deepEqual(reasons(result,'C'),['前提が保留'])
})

test('A07 不正な識別子、版、権限を示す拡張、依存の重複を拒否し入力値を表示しない',()=>{
  for (const change of [
    {id:'a'}, {id:null}, {id:'X'.repeat(41)}, {owner:'Dev'}, {owner:'d'.repeat(41)},
    {patch:'abc'}, {base:123}, {base:'A'.repeat(64)}, {needs:['A','A']},
    {needs:[null]}, {needs:'X'}, {outcome:'approved'}, {approval:'PRIVATE'}
  ]) {
    assert.throws(()=>reconcile(before,[{...now(before)[0],...change}]),error=>{
      assert.doesNotMatch(error.message,/PRIVATE/)
      return true
    })
  }
  for (const plan of [null,[],[before[0],before[0]],[{...before[0],owner:null}],[{id:'Q'}]])
    assert.throws(()=>reconcile(plan,[]))
  assert.throws(()=>reconcile(before,null))
})

test('A07 3項目の全512依存図×8通りの結果不明を、単純な固定点計算と比較',()=>{
  const ids=['A','B','C']
  for (let edges=0;edges<512;edges++) {
    const plan = ids.map((id,i)=>line(id,ids.filter((_,j)=>edges & (1<<(i*3+j)))))
    for (let missing=0;missing<8;missing++) {
      const rows = now(plan)
      rows.forEach((r,i)=>{if (missing & (1<<i)) r.outcome='unknown'})
      const safe = new Set()
      for (let n=0;n<3;n++) for (const row of rows)
        if (row.outcome==='known' && row.needs.every(k=>safe.has(k))) safe.add(row.id)
      const result = reconcile(plan,rows)
      assert.deepEqual(result.inspect,[...safe].sort())
      assert.deepEqual(result.hold.map(r=>r.id),ids.filter(id=>!safe.has(id)))
    }
  }
})

test('A07 3万段の依存で再帰せずに末端の結果不明を全段に伝える',()=>{
  const count=30000
  const plan=Array.from({length:count},(_,i)=>line('N'+i,i+1<count?['N'+(i+1)]:[]))
  const rows=now(plan)
  rows.at(-1).outcome='unknown'
  const result=reconcile(plan,rows)
  assert.equal(result.hold.length,count)
  assert.deepEqual(result.inspect,[])
  assert.deepEqual(reasons(result,'N0'),['前提が保留'])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { affiliation } from '../src/affiliation.mjs'

const sample = JSON.parse(readFileSync(new URL('../examples/affiliation.json',import.meta.url)))
function build(rows) {
  const counts = rows.map(([branch,count]) => ({branch,count}))
  const register = rows.filter(r => r[2]).map(([branch,,company]) => ({
    branch,company,from:'2026-06-30',until:'2026-07-01',ref:'REF-'+branch
  }))
  return {...sample,operator:counts[0].branch,counts,register}
}

test('A　支店コードの接頭辞で法人を決めない', () => {
  const r = affiliation(build([['A01',1],['A02',1],['B01',1]]))
  assert.deepEqual(r.observed,[1])
  assert.deepEqual(r.gap,[0,1,2])
  assert.equal(r.status,'hold')
  assert.deepEqual(r.missing,['A01','A02','B01'])
  assert.equal(r.to,'要件定義担当')
})
test('B　適用開始日から法人台帳の対応を使う', () => {
  const data = build([['K01',2,'AOI'],['K02',4,'KIRI'],['T09',3,'AOI'],['K03',1,'KIRI']])
  data.register.push({...data.register[2],ref:'REF-2'})
  const r = affiliation(data)
  assert.deepEqual(r.observed,[2])
  assert.deepEqual(r.gap,[3])
  assert.equal(r.status,'resolved')
  assert.equal(r.evidence[2].records.length,2)
})
test('C　移管前の所属を採用せず、支店単位の人数差を残す', () => {
  const before = structuredClone(sample)
  const r = affiliation(sample)
  assert.deepEqual(sample,before)
  assert.deepEqual(r.observed,[3])
  assert.deepEqual(r.gap,[2,6])
  assert.deepEqual(r.missing,['Z02'])
  assert.equal(r.status,'hold')
  assert.deepEqual(r.evidence[1].records,[{...sample.register[1],current:false}])
  assert.equal(r.asOf,sample.asOf)
})
test('自支店の対応が不明なら既知の同一法人を分割せず、異法人を合算しない', () => {
  const r = affiliation(build([['B',0],['C',1,'X'],['D',2,'X'],['F',4,'Y']]))
  assert.deepEqual(r.gap,[0,3,4])
  assert.equal(r.status,'hold')
})
test('同日終了と将来分を除く。人数差が一意でも台帳欠測を保留', () => {
  const data = build([['B',0,'X'],['C',0,'Y']])
  assert.equal(affiliation({...data,asOf:'2026-07-01'}).status,'hold')
  assert.deepEqual(affiliation({...data,asOf:'2026-06-29'}).missing,['B','C'])
  assert.deepEqual(affiliation({...data,asOf:'2026-07-01'}).gap,[0])
})
test('同時に有効な異法人の行を検出し、順序に依存せず算出を保留', () => {
  const data = build([['B',1,'X'],['C',1,'Y']])
  data.register.push({...data.register[1],ref:'ALT',company:'X'})
  for (const register of [data.register,[...data.register].reverse()]) {
    const r = affiliation({...data,register})
    assert.deepEqual(r.conflicting,['C'])
    assert.equal(r.status,'hold')
    assert.equal(r.gap,null)
    assert.equal(r.limitExceeded,false)
  }
})
test('不正日、期間逆転、支店重複、窓口欠測、不正人数、根拠不足を拒否', () => {
  const a = sample.register[0]
  for (const edits of [
    {asOf:'2026-02-29'}, {asOf:'2026-04-31'}, {asOf:'2026-6-30'},
    {register:[{...a,until:a.from}]}, {register:[{...a,until:'2025-12-31'}]},
    {counts:[...sample.counts,sample.counts[0]]}, {operator:'OTHER'},
    {counts:[{branch:'Z01',count:-1}]}, {counts:[{branch:'Z01',count:1.5}]},
    {register:[{...a,ref:''}]}, {rule:'  '}, {observation:null}, {override:true}
  ]) assert.throws(() => affiliation({...sample,...edits}))
})
test('上限ちょうどと超過時を区別し、候補を途中で切り捨てない', () => {
  const data = n => build([['OP',0],...Array.from({length:n},(_,i) => ['B'+i,2**i])])
  assert.equal(affiliation(data(12)).gap.length,4096)
  const over = affiliation(data(13))
  assert.equal(over.status,'hold')
  assert.equal(over.limitExceeded,true)
  assert.equal(over.gap,null)
  assert.throws(() => affiliation(build(Array.from({length:129},(_,i) => ['B'+i,1]))))
  assert.throws(() => affiliation({...sample,register:Array(1025).fill(sample.register[0])}))
})
test('4支店の全81通りの部分台帳を法人割当の総当たりと照合', () => {
  const ids = ['X','Y',undefined]
  function combinations(choices) {
    return choices.reduce((rows,set) => rows.flatMap(row => set.map(x => [...row,x])),[[]])
  }
  for (const partial of combinations(Array(4).fill(ids))) {
    const rows = partial.map((company,i) => ['B'+i,2**i,company])
    const all = combinations(partial.map(c => c ? [c] : ['X','Y','Z','W']))
    const gaps = all.map(row => row.slice(1).reduce((sum,c,i) => sum + (c === row[0] ? 2**(i+1) : 0),0))
    assert.deepEqual(affiliation(build(rows)).gap,[...new Set(gaps)].sort((a,b) => a-b))
  }
})

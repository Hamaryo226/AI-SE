import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {observations,classify} from '../cross-review/check.mjs'
import {members,finance} from './inputs.mjs'
import {account} from './account.mjs'
const read=file=>readFileSync(file,'utf8')
const json=name=>JSON.parse(read('g2/evidence/'+name+'.json'))
const table=file=>read(file).split('\n').filter(s=>/^\| T\d+ /.test(s)).map(s=>s.split('|').slice(1,-1).map(v=>v.trim()))
const source=table('member-system/test-cases.md')
const plan=table('g2/cases.md')
const ids=Array.from({length:52},(_,i)=>'T'+String(i+1).padStart(2,'0'))
for(const rows of [source,plan]) assert.deepEqual(rows.map(r=>r[0]),ids)
const cases=source.map(([id,requirement,design,topic,action,expected],i)=>{
  const [,initial,environment,reset]=plan[i]
  assert.ok([requirement,design,topic,action,expected,initial,environment,reset].every(Boolean),id)
  assert.equal(plan[i].length,4)
  assert.ok('API 競合 移行 画面 日次 障害 負荷 集計 復旧 端末'.split(' ').includes(environment))
  return {id,requirement,design,topic,initial,environment,reset,action,expected}
})
const results=json('children')
assert.deepEqual([...new Set(results.map(r=>r.id))],Object.keys(observations))
assert.equal(Object.keys(observations).length,13)
assert.equal(Object.values(observations).flat().length,36)
for(const id of Object.keys(observations)){
  assert.deepEqual(results.filter(r=>r.id===id).map(r=>r.trial),id==='T30'?['creation','preflight']:['default'])
}
for(const {id,children,verdict} of results){
  assert.deepEqual(children.map(c=>c.condition),observations[id])
  for(const c of children){
    assert.ok(Object.hasOwn(c,'actual')&&Object.hasOwn(c,'expected'))
    assert.deepEqual(c.actual,c.expected)
  }
  assert.equal(classify(id,children.map(c=>c.pass)),verdict)
  assert.equal(verdict,'合格候補')
}
const {rows,summary,digest}=json('catalog')
const {tests}=json('observed')
assert.equal(rows.length,512)
assert.equal(new Set(rows.map(r=>r.file)).size,86)
for(const [i,r] of rows.entries()){
  const t=tests[i]
  assert.deepEqual([r.file,r.line,r.name],[t.file,t.line,t.name])
  assert.deepEqual(r.checks.map(c=>c.n),t.lines)
  assert.ok(r.checks.every(c=>c.basis && c.code))
}
const trial=account(members().members[0])
const first=trial.pay(finance,'P1',400)
const next=trial.pay({...finance,id:'F2'},'P2',400)
const accounting={
  owner:'経理責任者',decision:'保留',approval:null,
  scope:'別要求ID・同額の再入力と正当な別入金の区別',
  demonstration:{first,next,after:trial.snapshot()},
  unresolved:['入金証憑の一意キーと適用範囲','証憑欠落・衝突・取消再登録時の扱い','Q02 締日','Q03 割引と例外'],
  resume:'承認者・日付・決定根拠を記録後、同一証憑の別IDと同額別証憑を順次・並行で再試験'
}
console.log(JSON.stringify({candidate:'G2-1',environment:[process.version,process.platform,process.arch],
  digest,summary,accounting,cases},null,2))

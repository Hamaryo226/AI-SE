import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {measure} from './roles.mjs'

const result=measure()
const evidence=id=>result.rows.find(r=>r.id===id).evidence
const sha=raw=>createHash('sha256').update(raw).digest('hex')
const read=file=>readFileSync(new URL('../ridge/'+file,import.meta.url))
const count=values=>new Set(values).size

test('13項目を新しい一時領域で再現し、独立性と宛先削除の部分試験を明示する',()=>{
  assert.deepEqual(result.rows.map(r=>r.id),['ROLE-013','ROLE-026','ROLE-027','ROLE-028','ROLE-029',
    'LINK-001','LINK-002','LINK-003','LINK-004','LINK-005','LINK-006','LINK-007','LINK-008'])
  for(const row of result.rows)assert.equal(row.ok,true,row.id)
  assert.match(result.rows[0].method,/独立性のみ/)
  assert.match(result.rows[5].method,/宛先削除のみ/)
  assert.deepEqual(measure(),result)
})

test('ROLE-029 同梱例と所有する旧仕様で操作のみ変更。範囲外と指紋不正を区別する',()=>{
  const {policyConsistent,supplied,synthetic,base,wrongPin,preflight}=evidence('ROLE-029')
  assert.ok(policyConsistent)
  assert.equal(base,sha(read('lab/legacy/spec.md')))
  assert.deepEqual(supplied.map(t=>[t.operation,t.exit]),[['read',0],['implement',2],['read',0]])
  assert.deepEqual(supplied[1].issues,[{row:3,code:'OPERATION_OUTSIDE_ROLE'}])
  assert.deepEqual(supplied[0],supplied[2])
  assert.deepEqual(synthetic.map(t=>[t.operation,t.exit]),[
    ['read',0],['edit-copy',2],['read',0],['implement',2],['read',0],['analyze',0]
  ])
  assert.equal(count(synthetic.map(t=>t.pin)),4)
  assert.deepEqual(synthetic[0],synthetic[2])
  assert.deepEqual(synthetic[0],synthetic[4])
  for(const i of [1,3])assert.deepEqual(synthetic[i].issues,[{row:1,code:'OPERATION_OUTSIDE_ROLE'}])
  assert.equal(wrongPin.pin,synthetic[0].pin)
  assert.deepEqual([wrongPin.exit,wrongPin.code],[1,'PLAN'])
  for(const r of [...supplied,...synthetic,wrongPin,preflight.before,preflight.held]){
    assert.equal(r.mode,'inspect-only')
    assert.equal(r.humanAcceptance,'pending')
    for(const flag of ['executionAllowed','approvalTransferred','publicationApproved','startNextSprint','deliveryVerified'])assert.equal(r[flag],false)
  }
})

test('ROLE-029 受入草案なしでも未完2件を表示し、分担保留なら草案を未判定にする。変更予定者とQAの兼任も検出',()=>{
  const {preflight:{before,held,restored},writerQa,regression}=evidence('ROLE-029')
  assert.deepEqual(before.drafts,{packets:1,findings:0,unchanged:true,outstanding:2,contentVerified:false})
  assert.deepEqual(held.issues,[{row:1,code:'OPERATION_OUTSIDE_ROLE'}])
  assert.ok(!Object.hasOwn(held,'drafts')&&restored)
  assert.deepEqual(writerQa.conflict.issues,[{row:1,code:'INDEPENDENCE_CONFLICT'}])
  assert.ok(regression&&writerQa.restored)
})

test('ROLE-013・026〜028 兼任11組、欠員37欄、IDの型と形式、有効な別役割への差し替え',()=>{
  const {pairs}=evidence('ROLE-013')
  assert.equal(count(pairs.filter(p=>p.held).map(p=>p.a+'/'+p.b)),11)
  assert.deepEqual(pairs.filter(t=>t.a==='security').map(t=>t.b).sort(),['backend','frontend'])
  const {missing}=evidence('ROLE-026')
  assert.equal(count(missing),37)
  assert.equal(missing.filter(k=>k.startsWith('human-')).length,13)
  const {invalid,valid,duplicate}=evidence('ROLE-027')
  for(const value of [1,'1',null,'a'.repeat(41)])assert.ok(invalid.some(t=>t.value===value&&t.held))
  assert.deepEqual(valid,[true,true])
  assert.ok(duplicate)
  const {roles}=evidence('ROLE-028')
  assert.equal(count(roles.map(t=>t.from)),24)
  assert.equal(count(roles.filter(r=>r.held&&r.restored&&r.from!==r.replacement).map(r=>r.id)),26)
})

test('LINK-001・002・005 41経路で44通を外し、保留3経路の混入と全経路の兼任を検出',()=>{
  const {deletions}=evidence('LINK-001')
  assert.equal(count(deletions.map(t=>t.from+' '+t.to)),41)
  assert.equal(count(deletions.filter(t=>t.held&&t.restored).map(t=>t.id+' '+t.to)),44)
  assert.deepEqual(deletions.filter(t=>t.from==='architect').map(t=>t.to),['human-design'])
  const {withheld}=evidence('LINK-005')
  assert.deepEqual(withheld.filter(t=>t.refused&&t.restored).map(t=>t.to).sort(),['api','database','infrastructure'])
  const {self}=evidence('LINK-002')
  assert.equal(count(self.filter(t=>t.held).map(t=>t.from+' '+t.to)),44)
  assert.equal(self.find(t=>t.from==='analyst').reason,'自己引き継ぎ analyst requirements')
})

test('LINK-003・004 依存32組と26版。2つのQA成果も別の草案として記録',()=>{
  const {upstream}=evidence('LINK-003')
  assert.equal(count(upstream.filter(t=>t.held).map(t=>t.from+' '+t.to)),32)
  assert.deepEqual(upstream.filter(t=>t.to==='RELEASE').map(t=>t.from).sort(),['COVERAGE','DELIVERY','MIGRATION','PERFORMANCE'])
  const {revisions}=evidence('LINK-004')
  assert.equal(count(revisions.filter(t=>t.held&&t.exact&&t.restored).map(t=>t.base)),26)
  const version=id=>revisions.find(t=>t.id===id).base
  assert.notEqual(version('HANDOVER'),version('AGREEMENT'))
})

test('LINK-006・007 観測先の2件を原本と照合。自由記述の変更5件は元計画での照合時に止まる',()=>{
  const raw=read('lab/evidence.json')
  const {fields}=evidence('LINK-006')
  for(const [id,index] of [['renewal',3],['screen',7]]){
    const row=fields.find(t=>t.id===id)
    assert.ok(row.removed&&row.added&&row.restored)
    assert.deepEqual(row.observation,{file:'lab/evidence.json',pointer:'/steps/'+index,sha256:sha(raw),
      observedSha256:sha(JSON.stringify(JSON.parse(raw).steps[index].checked))})
  }
  const {contents}=evidence('LINK-007')
  assert.deepEqual(contents.map(t=>t.id).sort(),['authorization','billing','evaluation','migration','release'])
  for(const row of contents){
    assert.notEqual(row.before,row.after)
    assert.ok(row.acceptedAtRecord&&row.held&&row.restored)
  }
})

test('LINK-008 要約5欄の異なる値を履歴と突合し、いずれも復元後は一致',()=>{
  const {checks}=evidence('LINK-008')
  assert.deepEqual(checks.filter(t=>t.held&&t.restored).map(t=>t.field),['scope.owners','evidence','questions','lastCorrection','decisions'])
})

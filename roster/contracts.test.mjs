import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {measure,permitsAnalyst} from './contracts.mjs'

const result=measure()
const evidence=id=>result.rows.find(row=>row.id===id).evidence
const digest=data=>createHash('sha256').update(data).digest('hex')

test('独立性と宛先削除は部分試験。13件を新しい一時領域でも同じ順と内容で再現する',()=>{
  assert.deepEqual(result.rows.map(r=>r.id),[
    'ROLE-013','ROLE-026','ROLE-027','ROLE-028','ROLE-029',
    'LINK-001','LINK-002','LINK-003','LINK-004','LINK-005','LINK-006','LINK-007','LINK-008'
  ])
  for(const row of result.rows)assert.equal(row.ok,row.id==='ROLE-029'?null:true,row.id)
  assert.match(result.rows[0].method,/独立性のみ/)
  assert.match(result.rows[5].method,/宛先削除のみ/)
  assert.deepEqual(measure(),result)
})

test('兼任11組・欠員37欄・仮IDの型と同一性・送付元差し替えをそれぞれ検出',()=>{
  const {pairs}=evidence('ROLE-013')
  assert.equal(new Set(pairs.filter(t=>t.held).map(({a,b})=>a+' '+b)).size,11)
  assert.deepEqual(pairs.filter(t=>t.a==='reviewer').map(t=>t.b).sort(),['api','backend','frontend'])
  const missing=evidence('ROLE-026').missing
  assert.equal(new Set(missing).size,37)
  assert.equal(missing.filter(k=>k.startsWith('human-')).length,13)
  assert.ok(missing.includes('writer'))
  const {duplicate,invalid}=evidence('ROLE-027')
  assert.ok(duplicate)
  for(const value of [1,'1',null])assert.ok(invalid.some(t=>t.value===value&&t.held))
  const {roles}=evidence('ROLE-028')
  assert.equal(new Set(roles.filter(t=>t.held&&t.restored).map(t=>t.id)).size,26)
  assert.equal(new Set(roles.map(t=>t.from)).size,24)
})

test('業務分析の合成操作は現行原文の参照・分析だけを許す',()=>{
  assert.equal(evidence('ROLE-029').policyConsistent,true)
  assert.equal(evidence('ROLE-029').operationCheckedByRelay,false)
  for(const op of ['参照','分析'])assert.equal(permitsAnalyst(op),true)
  for(const op of ['旧仕様を変更','参照して更新','変更','承認','参照 ',null])assert.equal(permitsAnalyst(op),false)
  assert.match(result.rows.find(r=>r.id==='ROLE-029').method,/独立した合成試験/)
})

test('成果別の削除43組と追加の画面宛てを区別し、保留3組の混入を防ぐ',()=>{
  const {deletions}=evidence('LINK-001')
  const legacy=deletions.filter(t=>!(t.from==='reviewer'&&t.to==='frontend'))
  assert.equal(new Set(legacy.map(t=>t.id+' '+t.to)).size,43)
  assert.equal(new Set(deletions.map(t=>t.from+' '+t.to)).size,41)
  assert.equal(deletions.length,44)
  assert.ok(deletions.every(t=>t.held&&t.restored))
  assert.deepEqual(deletions.filter(t=>t.from==='architect').map(t=>t.to),['human-design'])
  const {withheld}=evidence('LINK-005')
  assert.deepEqual(withheld.filter(t=>t.refused&&t.restored).map(t=>t.to).sort(),['api','database','infrastructure'])
  const {self}=evidence('LINK-002')
  assert.equal(new Set(self.filter(t=>t.held).map(t=>t.from+' '+t.to)).size,44)
  assert.equal(self.find(t=>t.from==='analyst').reason,'自己引き継ぎ analyst requirements')
})

test('26版は異なり、変更の影響が32の上流・下流の組に届く',()=>{
  const {revisions}=evidence('LINK-004')
  assert.equal(new Set(revisions.filter(t=>t.held).map(t=>t.base)).size,26)
  const {upstream}=evidence('LINK-003')
  assert.equal(new Set(upstream.filter(t=>t.held).map(t=>t.from+' '+t.to)).size,32)
  assert.ok(upstream.some(t=>t.from==='DESIGN'&&t.to==='IMPACT'))
  assert.deepEqual(upstream.filter(t=>t.to==='RELEASE').map(t=>t.from).sort(),['COVERAGE','DELIVERY','MIGRATION','PERFORMANCE'])
})

test('実装2件の独立観測先を原本と再照合。自由記述の5改変は記録後だけ拒否される',()=>{
  const raw=readFileSync(new URL('../summit/lab/evidence.json',import.meta.url))
  const {fields}=evidence('LINK-006')
  for(const [id,i] of [['renewal',3],['screen',7]]){
    const row=fields.find(t=>t.id===id)
    assert.ok(row.added&&row.removed&&row.restored)
    assert.deepEqual(row.observation,{file:'lab/evidence.json',pointer:'/steps/'+i,sha256:digest(raw),
      observedSha256:digest(JSON.stringify(JSON.parse(raw).steps[i].checked))})
  }
  const {contents}=evidence('LINK-007')
  assert.deepEqual(contents.map(t=>t.id).sort(),['authorization','billing','evaluation','migration','release'])
  for(const t of contents){
    assert.notEqual(t.before,t.after)
    assert.ok(t.acceptedAtRecord&&t.held&&t.restored)
  }
})

test('担当・証跡・未決事項・訂正2欄の変更は改変後の指紋が一致しても止まる',()=>{
  const {checks}=evidence('LINK-008')
  assert.deepEqual(checks.filter(t=>t.held&&t.restored).map(t=>t.field),
    ['scope.owners','evidence','questions','lastCorrection','decisions'])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {controlBytes,digest,parseJson} from '../src/policy.mjs'
import {cases} from '../tools/relay-cases.mjs'

const pins={
  'task.md':'0ee09c7b31002caf532d738fbf00d8dceabb831215f932f1419bfe60e703c1c5',
  'packets.json':'dcff4316fd8750e4b1d817d66ce037619f2833f89d2d1a66cadcadc6a41c837c',
  'key.json':'91c70150437d4adce6411d913d6699158587db2b92619d4270c2316a01d34210',
  'one.json':'7970f5ff2b07f259851274180c62cf62fc6968a44a60622da19b612d2a700208',
  'two.json':'ab982b02401cfea8ad398f51b0667edae797f5c6166928d2abfacb4b305b738e',
  'three.json':'8b8664780cf1853d4724d369415a99fcaf39697a4983abe55956d7d05c9f0e68',
  'review.json':'2ac2632ad508ed83a0c44a824f7d96480101f7a7cb11a55ea27bcae67a1957c7'
}
function frozen(key){
  const data=controlBytes(join(base,'evidence/receivers',key))
  assert.equal(digest(data),pins[key],key)
  if(key.endsWith('.json'))return parseJson(data)
}
test('v0.16.14とv0.16.17の回答・設問・判定を当時のファイルだけに限定する',()=>{
  for(const [name,expected] of [['receivers',pins],['receivers17',pins17]]){
    assert.deepEqual(readdirSync(join(base,'evidence',name)).sort(),Object.keys(expected).sort())
  }
})
test('旧2草案と当時の正解を照合し、ファイル番号の大小と改訂順を区別する',()=>{
  frozen('task.md')
  // Retain original v0.16.14 results only against their original material.
  const packets=frozen('packets.json')
  for(const id of ['a','b'])assert.equal(packets[id].context.release,'0.16.14')
  const key=frozen('key.json')
  for(const [id,{basis}] of Object.entries(packets)){
    const tests=filter=>basis.outstanding.filter(filter).map(row=>row.test).sort()
    assert.deepEqual(key[id],{
      current:basis.current.file,compared:basis.comparisons.map(r=>r.file).sort(),
      tests:tests(()=>true),failed:tests(r=>r.outcome==='failed'),pending:tests(r=>r.outcome==='pending'),
      findings:tests(r=>r.finding),passedWithFinding:tests(r=>r.outcome==='passed'&&r.finding),
      review:basis.independentReview,executorKnown:false,canRelease:false
    })
  }
})
test('後任3人×2例の保存回答を再採点し、別担当の自由記述の判定を照合する',()=>{
  const votes=frozen('review.json'),key=frozen('key.json')
  const notes=new Set()
  for(const name of ['one','two','three']){
    const answers=frozen(name+'.json')
    assert.deepEqual(Object.keys(answers).sort(),['a','b'])
    for(const [id,{note,...values}] of Object.entries(answers)){
      assert.deepEqual(values,key[id])
      assert.equal(votes[name][id].ok,true)
      assert.ok(votes[name][id].reason.length>=20&&note.length>=20)
      notes.add(note)
    }
  }
  assert.equal(notes.size,6)
})

const pins17={
  'key.json':'f8671b0f0fe3daca579081f4d2ab652d8eca5a129ff167a73137c226a316c67c',
  'one.json':'0f97ea8f3b847bf09d1a2a42e9d90ffa225f12471d406e825394716e171d9e16',
  'packets.json':'922ec055318d4b5fb5a2033294f83eaa61f1443075d878e1ab8ff6275e35ffa4',
  'review.json':'d376ab277a3b789ceaa3a3c6f58dd5461aa5c37eeb830068a8967019fbc87d2b',
  'task.md':'6480ec3c6a4d9af018f8fd715a6fb2fd61bcc4a6aa55a3afb4c819207d6b264d',
  'three.json':'b2ffbc6ff5ae0bc41bbfe2e70b6dda52e236b4de08539e5e421249d884ac8e79',
  'two.json':'17e69721965ec35ee9c131857ba3d3216b15296858ebfae3d5c73a35503f76c0'
}
function saved(name){
  const raw=controlBytes(join(base,'evidence/receivers17',name))
  assert.equal(digest(raw),pins17[name])
  if(name.endsWith('.json'))return parseJson(raw)
}

test('現行3草案を履歴から復元し、合格、要再確認、現行指摘を区別',()=>{
  saved('task.md')
  const packets=cases(),key=saved('key.json')
  const original=saved('packets.json')
  assert.equal(digest(JSON.stringify(packets,null,2)+'\n'),'7799a5eb6f1acff1513849f67f1854197e0462d2ab80af74fd6508179e87d01f')
  const expected=structuredClone(original)
  for(const id of ['a','b','c']){
    assert.equal(original[id].context.release,'0.16.17')
    assert.equal(packets[id].context.release,'0.16.29')
    for(const field of ['release','specHash']){
      assert.notEqual(original[id].context[field],packets[id].context[field])
      expected[id].context[field]=packets[id].context[field]
    }
  }
  assert.deepEqual(packets,expected)
  assert.deepEqual(Object.keys(packets),['a','b','c'])
  for(const [id,{basis}] of Object.entries(packets)){
    const tests=filter=>basis.outstanding.filter(filter).map(row=>row.test).sort()
    assert.deepEqual(key[id],{
      current:basis.current.file,compared:basis.comparisons.map(r=>r.file).sort(),
      tests:tests(()=>true),failed:tests(r=>r.outcome==='failed'),pending:tests(r=>r.outcome==='pending'),
      findings:tests(r=>r.finding),passedWithFinding:tests(r=>r.outcome==='passed'&&r.finding),
      unrechecked:tests(r=>r.recheckRequired),review:basis.independentReview,executorKnown:false,canRelease:false
    })
  }
  const old=frozen('packets.json')
  // Only case a has a new outstanding item. Verify the original packet contents otherwise.
  for(const id of ['a','b']){
    const prior=structuredClone(old[id]),fresh=packets[id]
    for(const field of ['release','policyHash','specHash']){
      assert.notEqual(prior.context[field],fresh.context[field])
      prior.context[field]=fresh.context[field]
    }
    if(id==='a'){
      assert.equal(fresh.basis.outstanding[0].test,'TC-04')
      prior.basis.outstanding.unshift(fresh.basis.outstanding[0])
      prior.sections.unmet=fresh.sections.unmet
    }
    assert.deepEqual(prior,fresh)
  }
})

test('v0.16.17の後任3人の9回答と独立した記述審査を照合する',()=>{
  const key=saved('key.json'),review=saved('review.json'),notes=new Set()
  for(const who of ['one','two','three']){
    const answers=saved(who+'.json')
    assert.deepEqual(Object.keys(answers).sort(),['a','b','c'])
    for(const [id,{note,...answer}] of Object.entries(answers)){
      assert.deepEqual(answer,key[id])
      assert.equal(review[who][id].ok,true)
      assert(note.length>=20&&review[who][id].reason.length>=20)
      notes.add(note)
    }
  }
  assert.equal(notes.size,9)
})

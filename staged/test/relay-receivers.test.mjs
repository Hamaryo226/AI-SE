import test from 'node:test'
import assert from 'node:assert/strict'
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
test('2つの草案・正解を再構成し、ファイル番号の大小と改訂順を区別する',()=>{
  frozen('task.md')
  const packets=cases()
  assert.deepEqual(packets,frozen('packets.json'))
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

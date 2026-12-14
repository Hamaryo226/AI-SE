import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fixture, migrate} from '../lab/model.mjs'
import {searchData, search} from '../lab/proposals/compare.mjs'
import {exactDirectory, memberScale, resumeBatch} from '../src/member-scale.mjs'

const clerk = {tenant:'A',branch:'01',role:'clerk'}

test('A02 旧8桁と同じ接頭辞を持つ別会員を除外し、法人別に新旧完全一致を明示する',()=>{
  const rows = fixture()
  rows.push({...rows[0],memberId:'12340000',contract:'K0005'})
  const {find} = exactDirectory(rows,migrate(rows))
  const query = '00001234'
  assert.deepEqual(search(searchData(),clerk,'currentPrefix',query).map(x=>x.id),['000012340000'])
  assert.deepEqual(find(clerk,'oldExact',query),{id:'000000001234',fee:1005,renew:true})
  assert.equal(find({...clerk,tenant:'B'},'oldExact',query).fee,5000)
  assert.equal(find({...clerk,branch:'02'},'oldExact',query),null)
  assert.equal(find(clerk,'newExact','000012340000').id,'000012340000')
  for(const mode of [null,undefined,'currentPrefix','newPrefix','newExact']) assert.equal(find(clerk,mode,query),null)
  for(const input of [1234,['00001234'],null,'','0000','00001234\n','００００１２３４','000000001234'])
    assert.equal(find(clerk,'oldExact',input),null)
  for(const actor of [null,{}, {...clerk,tenant:['A']}, {...clerk,role:'admin'}, {...clerk,branch:1}])
    assert.equal(find(actor,'oldExact',query),null)
})

test('A02 新規会員の入力した旧番号を無視。受付後のデータ変更と重複契約を反映しない',()=>{
  const source = fixture()
  const target = migrate(source)
  const arrival = {...target.rows[0],memberId:'000100001234',contract:'K0005',legacyId:'00001234'}
  const {find,ready,held} = exactDirectory(source,target,[arrival])
  assert.deepEqual(held,[['A/000100001234','ID_MAP_REQUIRED']])
  assert.equal(ready.length,source.length)
  assert.throws(()=>exactDirectory(source,target,[{...arrival,contract:'K0001'}]),/DUPLICATE_CONTRACT/)
  arrival.branch = '02'
  target.rows[0].feeYen = 0
  assert.equal(find(clerk,'oldExact','00001234').fee,1005)
  assert.equal(find(clerk,'newExact','000100001234').fee,1005)
})

test('A03 再開点への追記・版混在・完了フラグの矛盾を拒否し、旧系を保存する',()=>{
  const source = fixture()
  const checkpoint = migrate(source,null,2)
  for(const property of ['register','rows']) {
    const bad = structuredClone(checkpoint)
    bad[property].push(bad[property][0])
    assert.throws(()=>resumeBatch(source,bad),/BAD_CHECKPOINT/)
  }
  assert.throws(()=>resumeBatch(source,{...checkpoint,complete:'false'}),/BAD_COMPLETION/)
  assert.throws(()=>resumeBatch(source.toReversed(),checkpoint),/SOURCE_CHANGED/)
  assert.throws(()=>exactDirectory([],migrate([])),/NOT_READY/)
  assert.deepEqual(resumeBatch(source,checkpoint),migrate(source))
  assert.deepEqual(source,fixture())
})

test('A02・A03 10法人合計10万件で再開・連携候補・復元を照合し、独立した欠陥例も再現',()=>{
  const result = memberScale()
  const reference = readFileSync(new URL('../evidence/member-scale.json',import.meta.url),'utf8')
  assert.equal(JSON.stringify(result,null,2)+'\n',reference)
  assert.equal(result.accepted,false)
  assert.equal(result.source,100000)
  assert.equal(result.ready,100000)
  assert.equal(result.held,10)
  assert.equal(Object.keys(result.stopped).length,10)
  for(const batch of result.batches) {
    assert.equal(batch.inputHash,batch.restoredHash)
    assert.deepEqual(batch.resumeOffsets,[9999,10001])
  }
})

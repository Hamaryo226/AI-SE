import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {digest, migrate} from '../lab/model.mjs'
import {advance, candidates, freezeDay, inspectMigration, recover, recoverySource} from '../src/migration-recovery.mjs'
import {migrationRecovery} from '../tools/migration-recovery.mjs'

test('A03 10万件の保存中断・応答消失・別プロセス再開と同一受付の同時到着を再現',async()=>{
  const report = await migrationRecovery()
  const saved = readFileSync(new URL('../evidence/migration-recovery.json',import.meta.url),'utf8')
  assert.equal(JSON.stringify(report,null,2)+'\n',saved)
  assert.equal(report.accepted,false)
  assert.equal(report.partial.retained,49999)
  assert.deepEqual(report.resumed,{from:50001,to:100000,complete:true})
  assert.equal(report.comparison.keys,100000)
  assert.deepEqual(report.comparison.parity,{count:[100000,100000],feeYen:['102397823862','102397823862'],differences:[]})
  assert.equal(report.recovery.restoredHash,report.snapshot)
  assert.equal(report.recovery.retained,100000)
  assert.deepEqual(report.ledger.concurrent,['RECEIVED','REPLAY'])
  assert.equal(report.ledger.afterLostReply,'REPLAY')
  assert.equal(report.ledger.rows,4)
  assert.equal(report.ledger.feeYen,15604)
})

test('A03 未処理行の訂正、再開点の改変、完了フラグの矛盾を拒否する',()=>{
  const source = recoverySource(5)
  const snapshot = digest(source)
  const prefix = advance(source,snapshot,null,25)
  const edited = source.with(-1,{...source.at(-1),feeYen:0})
  assert.throws(()=>advance(edited,snapshot,null,25),/SOURCE_CHANGED/)
  assert.throws(()=>advance(edited,digest(edited),prefix),/SOURCE_CHANGED/)
  assert.throws(()=>advance(source,snapshot,{...prefix,complete:true}),/BAD_COMPLETION/)
  for (const field of ['rows','register']) {
    const altered = {...prefix,[field]:prefix[field].toReversed()}
    assert.throws(()=>advance(source,snapshot,altered),/BAD_CHECKPOINT/)
  }
  assert.throws(()=>freezeDay(prefix),/NOT_READY/)
  assert.throws(()=>freezeDay({...prefix,complete:true}),/OUTBOX_CHANGED/)
  assert.throws(()=>freezeDay(migrate([])),/NOT_READY/)
  assert.deepEqual(advance(source,snapshot,prefix),migrate(source))
})

test('A03 日次履歴を保全。保留・送信済みの再掲載、欠落・改変後の送信候補生成と切り戻しを防ぐ',()=>{
  const source = recoverySource(5)
  const target = migrate(source)
  const day = freezeDay(target)
  const sent = day.with(-1,{...day.at(-1),state:'SENT'})
  assert.equal(candidates('MODERN',target,sent).length,49)
  assert.throws(()=>recover('MODERN',source,target,sent),/SENT_HISTORY/)
  assert.throws(()=>recover('LEGACY',source,target,day),/NOT_MODERN/)
  assert.throws(()=>recover('MODERN',source.toReversed(),target,day),/BACKUP_CHANGED/)
  for (const damaged of [undefined,day.slice(1),day.with(1,day[0]),day.with(1,{...day[1],payload:day[0].payload})]) {
    assert.throws(()=>candidates('MODERN',target,damaged),/OUTBOX_CHANGED/)
    assert.throws(()=>recover('MODERN',source,target,damaged),/OUTBOX_CHANGED/)
  }
  const changed = structuredClone(target)
  changed.rows[0].feeYen++
  changed.rows[1].feeYen--
  assert.throws(()=>recover('MODERN',source,changed,day),/TARGET_CHANGED/)
  assert.throws(()=>candidates('MODERN',changed,day),/OUTBOX_CHANGED/)
  const result = recover('MODERN',source,target,day)
  assert.deepEqual(result,{mode:'LEGACY',restored:source,history:day})
  assert.deepEqual(candidates(result.mode,target,day),[])
  assert.equal(sent.at(-1).state,'SENT')
})

test('A03 法人別の契約応答案、明細順、対応先、件数が同じ重複と欠落を確認する',()=>{
  const source = recoverySource(5)
  const target = migrate(source)
  const {contractModel} = inspectMigration(source,target)
  assert.equal(contractModel.compared,50)
  assert.deepEqual(contractModel.samples,[
    [{memberId:'00001234',contract:'K0001',feeYen:1005},{memberId:'000000001234',contract:'K0001',feeYen:1005}],
    [{memberId:'00001234',contract:'K0003',feeYen:5000},{memberId:'000000001234',contract:'K0003',feeYen:5000}],
    ['NOT_FOUND',404],['FORBIDDEN',403],['INVALID',400]
  ])
  const swapped = structuredClone(target)
  const [a,b] = swapped.register
  ;[a.memberId,b.memberId] = [b.memberId,a.memberId]
  for(const bad of [swapped,{...target,rows:target.rows.with(0,target.rows[1])},{...target,rows:target.rows.toReversed()}])
    assert.throws(()=>inspectMigration(source,bad),assert.AssertionError)
})

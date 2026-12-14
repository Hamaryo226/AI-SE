import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,migrate,ImportLedger,NumberMap,partnerRecord} from '../lab/model.mjs'

// Characterization only. An 18-byte line has no evidence of its origin.
test('LAB-05 法人の文脈を誤ると同じ旧番号の別会員に月額が紐付く危険を再現',()=>{
  const {rows,register}=migrate(fixture())
  const numbers=new NumberMap(register)
  const a=partnerRecord(rows[0],numbers).record
  const b=partnerRecord(rows[2],numbers).record
  assert.equal(a,'000012340000001005')
  assert.equal(b,'000012340000005000')
  const ledger=new ImportLedger(numbers)
  assert.equal(ledger.receive('A','X1',a).state,'RECEIVED')
  assert.equal(ledger.receive('A','X1',a).state,'REPLAY')
  const mismatch=ledger.receive('B','X1',a)
  assert.equal(mismatch.tenant,'B')
  assert.equal(mismatch.memberId,rows[2].memberId)
  assert.equal(mismatch.feeYen,1005)
  assert.notEqual(mismatch.feeYen,rows[2].feeYen)
  assert.throws(()=>ledger.receive('B','X1',b),/CONFLICTING_REPLAY/)
})

// Synthetic, single-business-day rehearsal. No database or transport.
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import {
  digest, fixture, key, legacyRecord, legacyScreen, migrate, nightly, NumberMap, partnerRecord,
  reconcile, rollback, screen
} from '../lab/model.mjs'
import {resumeBatch} from './member-scale.mjs'

export function recoverySource(perTenant = 10000) {
  assert.ok(Number.isSafeInteger(perTenant) && perTenant >= 5 && perTenant <= 10000)
  const samples = fixture()
  const source = []
  for (let t = 0; t < 10; t++) {
    const tenant = String.fromCharCode(65+t)
    // Include both original A/B batches in the independently scheduled receipt trial.
    const original = samples.filter(row => row.tenant === tenant)
    for (let i = 0; i < perTenant; i++) {
      const memberId = ['00001234','00000001','12340000','00000000'][i] ?? String(20000000+i)
      const branch = String(i === 2 ? 1 : 1+i%20).padStart(2,'0')
      const feeYen = i === 3 ? 0 : i === 4 ? 9999999999 : 1005 + 3995*t + i
      source.push(original[i] ?? {tenant, branch, memberId, feeYen, contract:'K'+(1000000+t*10000+i)})
    }
  }
  return source
}

// An absent or malformed checkpoint must never silently restart an existing run.
export function advance(source, snapshot, previous, limit) {
  if (snapshot !== digest(source)) throw Error('SOURCE_CHANGED')
  if (previous === null) return migrate(source, null, limit)
  return resumeBatch(source, previous, limit)
}

// One frozen row per tenant/member for this day. Recompute before replay or rollback.
// A sent item must still match the current payload and must never become READY again.
export function freezeDay(target, prior) {
  if (target.complete !== true || !target.rows.length) throw Error('NOT_READY')
  const numbers = new NumberMap(target.register)
  const seen = new Set()
  const legacy = []
  const rows = target.rows.map(row => {
    const id = key(row)
    if (seen.has(id)) throw Error('DUPLICATE_MEMBER')
    seen.add(id)
    const item = partnerRecord(row, numbers)
    if(item.state==='READY')legacy.push({...row,memberId:numbers.lookupOld(row)})
    return {id, feeYen:row.feeYen, state:item.state, payload:item.record ?? null}
  })
  if(legacy.length!==target.register.length || digest(legacy)!==target.snapshot)throw Error('OUTBOX_CHANGED')
  if (prior === undefined) return rows
  if (!Array.isArray(prior) || prior.length !== rows.length) throw Error('OUTBOX_CHANGED')
  for (const [index, row] of rows.entries()) {
    if (row.state === 'READY' && prior[index]?.state === 'SENT') row.state = 'SENT'
    if (!isDeepStrictEqual(row, prior[index])) throw Error('OUTBOX_CHANGED')
  }
  return rows
}

export function candidates(mode, target, outbox) {
  if (mode !== 'MODERN') return []
  if (!Array.isArray(outbox)) throw Error('OUTBOX_CHANGED')
  return freezeDay(target,outbox).filter(row => row.state === 'READY')
}

export function recover(mode, backup, target, outbox) {
  if (mode !== 'MODERN') throw Error('NOT_MODERN')
  if (!Array.isArray(outbox)) throw Error('OUTBOX_CHANGED')
  const restored = rollback(target, backup)
  const history = freezeDay(target, outbox)
  if (history.some(row => row.state === 'SENT')) throw Error('SENT_HISTORY')
  return {mode:'LEGACY', restored, history}
}

// Compare the contract fields in memory, including the five cases in lab/INTEGRATION.md.
// This does not serialize SOAP or invoke either Java endpoint.
function contractQueries(source, rows) {
  const oldByKey = new Map(source.map(row => [key(row),row]))
  const byKey = new Map(rows.map(row => [key(row),row]))
  const query = (actor, id, legacy) => {
    if (!['reader','clerk','approver'].includes(actor.role)) return legacy ? 'FORBIDDEN' : 403
    if (typeof id !== 'string' || !(legacy ? /^[0-9]{8}$/ : /^[0-9]{12}$/).test(id))
      return legacy ? 'INVALID' : 400
    const row = (legacy ? oldByKey : byKey).get(actor.tenant+'/'+id)
    const visible = row && (legacy ? legacyScreen : screen)(actor,row)
    if (!visible) return legacy ? 'NOT_FOUND' : 404
    return {memberId:visible.id,contract:row.contract,feeYen:visible.fee}
  }
  for (const old of source) {
    const actor = {tenant:old.tenant,branch:old.branch,role:'reader'}
    const before = query(actor,old.memberId,true)
    assert.deepEqual(before,{memberId:old.memberId,contract:old.contract,feeYen:old.feeYen})
    assert.deepEqual(query(actor,'0000'+old.memberId,false),{...before,memberId:'0000'+old.memberId})
  }
  const samples = [
    ['A','01','reader','00001234'], ['B','01','clerk','00001234'], ['A','02','reader','00001234'],
    ['A','01','outsider','00001234'], ['A','01','reader','1234']
  ].map(([tenant,branch,role,id]) => {
    const actor = {tenant,branch,role}
    return [query(actor,id,true),query(actor,'0000'+id,false)]
  })
  assert.deepEqual(samples.slice(2),[['NOT_FOUND',404],['FORBIDDEN',403],['INVALID',400]])
  assert.equal(samples[1][1].feeYen,5000)
  return {compared:source.length,samples}
}

export function inspectMigration(source, target) {
  assert.ok(isDeepStrictEqual(target,migrate(source)),'現行入力と移行結果が一致しません')
  const parity = reconcile(source, target.rows, target.register)
  assert.deepEqual(parity.differences, [])
  assert.equal(parity.count[0], parity.count[1])
  assert.equal(parity.feeYen[0], parity.feeYen[1])
  const outbox = freezeDay(target)
  const totals = {}
  // Check order and bytes against the independent legacy file, including leading zeroes.
  const contracts = source.map((old,i) => {
    const memberId = '0000'+old.memberId
    const row = {tenant:old.tenant, memberId, contract:old.contract}
    assert.equal(key(target.rows[i]), key(row))
    assert.equal(outbox[i].state, 'READY')
    assert.equal(outbox[i].payload, legacyRecord(old))
    assert.equal(Buffer.byteLength(outbox[i].payload), 18)
    const stats = totals[row.tenant] ??= {count:0, feeYen:0}
    stats.count++
    stats.feeYen += old.feeYen
    return row
  })
  const file = nightly(target.rows, contracts)
  for (const [i,old] of source.entries())
    assert.equal(file[i], [old.tenant,'0000'+old.memberId,old.contract,old.feeYen].join(','))
  return {parity, totals, keys:new Set(target.rows.map(key)).size, contractModel:contractQueries(source,target.rows),
    nightlyHash:digest(file), outboxHash:digest(outbox), outbox}
}

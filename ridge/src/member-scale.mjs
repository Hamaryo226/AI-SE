// Offline candidate only. No application, transport, or database writes.
import assert from 'node:assert/strict'
import {
  digest, key, legacyRecord, migrate, NumberMap, partnerRecord, rollback, screen, validateRow
} from '../lab/model.mjs'

// Trial policy: both identifiers require an explicit mode. The approved source,
// including the order of its frozen migration batch, is supplied independently.
export function exactDirectory(source, checkpoint, arrivals = []) {
  if (!source.length || checkpoint?.complete !== true) throw Error('NOT_READY')
  // This also proves the backup is restorable before any post-switch additions.
  const restored = rollback(checkpoint, source)
  const numbers = new NumberMap(checkpoint.register)
  const byId = new Map()
  const contracts = new Set()
  const ready = [], held = []
  for (const member of [...checkpoint.rows, ...arrivals]) {
    validateRow(member, 12)
    const ref = key(member)
    if (byId.has(ref)) throw Error('DUPLICATE_MEMBER')
    if (contracts.has(member.contract)) throw Error('DUPLICATE_CONTRACT')
    byId.set(ref, { ...member })
    contracts.add(member.contract)
    const output = partnerRecord(member, numbers)
    if (output.state === 'READY') ready.push([member.tenant, output.record])
    else held.push([ref, output.reason])
  }
  function find(actor, mode, query) {
    if (typeof actor?.tenant !== 'string' || !/^[A-Z]$/.test(actor.tenant) ||
        typeof query !== 'string') return null
    let id
    if (mode === 'oldExact' && /^[0-9]{8}$/.test(query))
      id = numbers.lookupNew(actor.tenant, query)
    else if (mode === 'newExact' && /^[0-9]{12}$/.test(query)) id = query
    else return null
    const member = id && byId.get(actor.tenant + '/' + id)
    return member ? screen(actor, member) : null
  }
  return { find, ready, held, restoredHash: digest(restored) }
}

export function resumeBatch(source, previous, length) {
  if (previous?.complete !== (previous?.rows?.length === source.length)) throw Error('BAD_COMPLETION')
  return migrate(source, previous, length)
}

// Each pair deliberately shares all 8-digit numbers. The first two rows within
// each tenant are the 00001234 vs 000012340000 same-branch prefix collision.
function trialPair(start, count) {
  const rows = [], arrivals = []
  for (const t of [start, start+1]) {
    const tenant = String.fromCharCode(65+t)
    for (let i=0; i<count; i++) {
      const memberId = ['00001234','12340000','99999999','00000000'][i] ?? String(20000000+i)
      const branch = String(i < 2 ? 1 : i%20+1).padStart(2,'0')
      const feeYen = i === 2 ? 9999999999 : i === 3 ? 0 : 1005+t*3995+i
      rows.push({tenant, branch, memberId, feeYen, contract: 'K'+(1000000+100000*t+i)})
    }
    // Old ID on an incoming row is an untrusted assertion. The suffix also
    // matches an actual legacy ID. Neither may substitute for the register.
    arrivals.push({tenant, branch:'01', memberId:'123400001234', legacyId:'00001234',
      feeYen:1005, contract:'K'+(9000000+t)})
  }
  return {rows,arrivals}
}

function checkPair(start,count) {
  const {rows,arrivals} = trialPair(start,count)
  const inputHash = digest(rows)
  const first = migrate(rows, null, count-1)
  const second = resumeBatch(rows, JSON.parse(JSON.stringify(first)), 2)
  const full = resumeBatch(rows, JSON.parse(JSON.stringify(second)))
  const outputHash = digest(full)
  assert.equal(outputHash, digest(migrate(rows)))
  assert.equal(outputHash, digest(resumeBatch(rows, full)))
  const {find, ready, held, restoredHash} = exactDirectory(rows,full,arrivals)
  assert.equal(restoredHash,inputHash)
  assert.equal(ready.length, rows.length)
  assert.deepEqual(held, arrivals.map(a=>[key(a),'ID_MAP_REQUIRED']))
  const totals = {}
  for (const [i,old] of rows.entries()) {
    const {tenant,branch,memberId,feeYen,contract} = old
    const id = '0000'+memberId
    assert.deepEqual(full.rows[i], {tenant,branch,memberId:id,feeYen,contract})
    assert.deepEqual(ready[i],[tenant,legacyRecord(old)])
    assert.equal(Buffer.byteLength(ready[i][1]),18)
    totals[tenant] = (totals[tenant] ?? 0) + feeYen
    const actor = {tenant,branch,role:'reader'}
    const view = {id,fee:feeYen,renew:false}
    assert.deepEqual(find(actor,'oldExact',memberId),view)
    assert.deepEqual(find({...actor,role:'approver'},'newExact',id),view)
    assert.deepEqual(find({...actor,role:'clerk'},'newExact',id),{...view,renew:true})
    assert.equal(find({...actor,branch:branch==='01'?'02':'01'},'oldExact',memberId),null)
    assert.equal(find({...actor,role:'outsider'},'newExact',id),null)
    assert.equal(find({...actor,tenant:'Z'},'oldExact',memberId),null)
  }
  for (const row of arrivals) {
    const actor = {tenant:row.tenant,branch:row.branch,role:'reader'}
    assert.equal(find(actor,'oldExact',row.legacyId).id,'000000001234')
    assert.equal(find(actor,'newExact',row.legacyId),null)
    assert.equal(find(actor,'newExact',row.memberId).id,row.memberId)
  }
  // This attempts recovery against a copy that now contains post-switch writes.
  assert.throws(()=>rollback({...full,rows:full.rows.concat(arrivals)},rows),/^Error: TARGET_CHANGED$/)
  assert.equal(digest(rows),inputHash)
  return {tenants:Object.keys(totals),count:rows.length,feeYen:totals,
    resumeOffsets:[first.rows.length,second.rows.length],inputHash,outputHash,restoredHash,
    ready:ready.length,held:held.length,queueHash:digest({ready,held})}
}

function exerciseFaults() {
  const {rows} = trialPair(0,8)
  const full = migrate(rows), first = migrate(rows,null,7)
  const edited = rows.map(x=>({...x}))
  edited[edited.length-1].feeYen++
  const shifted = structuredClone(full)
  shifted.rows[0].feeYen++
  shifted.rows[1].feeYen--
  const swapped = structuredClone(full)
  const [a,b] = swapped.register
  ;[a.memberId,b.memberId] = [b.memberId,a.memberId]
  const damaged = structuredClone(first)
  damaged.register.pop()
  const tests = [
    ['duplicateSource','DUPLICATE_MEMBER',()=>migrate([...rows,rows[0]])],
    ['partialRead','NOT_READY',()=>exactDirectory(rows,first)],
    ['falseCompletion','BAD_COMPLETION',()=>resumeBatch(rows,{...first,complete:true})],
    ['sourceDriftAfterCursor','SOURCE_CHANGED',()=>resumeBatch(edited,first)],
    ['missingMapAtResume','BAD_CHECKPOINT',()=>resumeBatch(rows,damaged)],
    ['swappedMap','TARGET_CHANGED',()=>exactDirectory(rows,swapped)],
    ['balancedFeeChange','TARGET_CHANGED',()=>exactDirectory(rows,shifted)],
    ['duplicateAfterSwitch','DUPLICATE_MEMBER',()=>exactDirectory(rows,full,[full.rows[0]])],
    ['missingFinalRow','TARGET_CHANGED',()=>exactDirectory(rows,{...full,rows:full.rows.slice(0,-1)})],
    ['backupDrift','BACKUP_CHANGED',()=>rollback(full,edited)]
  ]
  const observed = {}
  for (const [name,reason,perform] of tests) {
    assert.throws(perform,error=>error.message===reason)
    observed[name] = reason
  }
  assert.equal(exactDirectory(rows,resumeBatch(rows,first)).restoredHash,digest(rows))
  return observed
}

export function memberScale(count = 10000) {
  assert.ok(Number.isSafeInteger(count) && count >= 4 && count <= 10000)
  const batches = [0,2,4,6,8].map(start=>checkPair(start,count))
  const total = k=>batches.reduce((sum,row)=>sum+row[k],0)
  return {scope:'合成データによる法人別完全一致の検証候補。旧新アプリ・DB・実通信・人間の承認を含まない。',
    accepted:false,tenantCount:10,source:total('count'),ready:total('ready'),held:total('held'),
    batches,stopped:exerciseFaults()}
}

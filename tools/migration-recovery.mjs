import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempDisposableSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {digest, fixture, legacyRecord, migrate} from '../lab/model.mjs'
import {candidates, freezeDay, inspectMigration, recover, recoverySource} from '../src/migration-recovery.mjs'

async function run(cwd, job, participants = 1) {
  const children = []
  let waiting = 0
  const attempts = Array.from({length:participants}, async () => {
    const child = fork(new URL('./migration-worker.mjs',import.meta.url), [], {cwd, execArgv:[], timeout:60000})
    children.push(child)
    const replies = []
    const exit = once(child,'close')
    child.on('message',message => {
      if (message !== 'ready') replies.push(message)
      else if (++waiting === participants)
        for (const worker of children) worker.send('publish')
    })
    child.send({...job,wait:participants > 1})
    const [code,signal] = await exit
    assert.equal(signal,null)
    assert.equal(code,job.fault === 'partial' ? 71 : job.fault === 'lost' ? 72 : 0)
    assert.equal(replies.length,job.fault ? 0 : 1)
    return replies[0]
  })
  const results = await Promise.allSettled(attempts)
  for (const result of results) if (result.status === 'rejected') throw result.reason
  if (participants > 1) assert.equal(waiting,participants)
  return results.map(result => result.value).sort()
}

async function receipts(cwd, target) {
  const job = tenant => ({kind:'receipt',tenant,sender:'source-'+tenant,
    batch:{day:'2026-12-13',requestId:'X1',lines:fixture().filter(r=>r.tenant===tenant).map(legacyRecord)}})
  const a = job('A'), b = job('B')
  const concurrent = await run(cwd,a,2)
  assert.deepEqual(concurrent,['RECEIVED','REPLAY'])
  const [replay] = await run(cwd,a)
  assert.equal(replay,'REPLAY')
  const altered = structuredClone(a)
  altered.batch.lines = ['000012340000001006','000000010000008498']
  const [changed] = await run(cwd,altered)
  assert.equal(changed,'DETAIL_MISMATCH')
  const [misrouted] = await run(cwd,{...a,sender:'source-B'})
  assert.equal(misrouted,'ROUTE_MISMATCH')
  await run(cwd,{...b,fault:'lost'})
  const [afterLostReply] = await run(cwd,b)
  assert.equal(afterLostReply,'REPLAY')
  const ledger = readdirSync(cwd).filter(name=>name.startsWith('ledger-')).sort()
  assert.deepEqual(ledger,['ledger-A-2026-12-13-X1','ledger-B-2026-12-13-X1'])
  const records = ledger.map(name=>JSON.parse(readFileSync(join(cwd,name),'utf8')))
  const rows = records.flatMap(record=>record.rows)
  const expected = fixture().map(({tenant,memberId,feeYen}) => ({tenant,memberId:'0000'+memberId,feeYen}))
  assert.deepEqual(rows,expected)
  for (const row of rows) {
    const member = target.rows.find(r=>r.tenant===row.tenant && r.memberId===row.memberId)
    assert.equal(member.feeYen,row.feeYen)
  }
  return {concurrent,replay,changed,misrouted,afterLostReply,batches:records.length,
    rows:rows.length,feeYen:rows.reduce((sum,row)=>sum+row.feeYen,0),hash:digest(records)}
}

function cutover(backup, target, outbox) {
  const before = candidates('MODERN',target,outbox).length
  assert.equal(before,backup.length)
  const stopped = {}
  function stop(name, reason, action) {
    assert.throws(action, error=>error.message === reason)
    stopped[name] = reason
  }
  const sent = outbox.with(0,{...outbox[0], state:'SENT'})
  const replay = freezeDay(target,sent)
  assert.deepEqual(replay,sent)
  const afterSent = candidates('MODERN',target,replay)
  assert.equal(afterSent.length,before-1)
  assert.ok(!afterSent.some(row=>row.id === sent[0].id))
  stop('sent','SENT_HISTORY',()=>recover('MODERN',backup,target,sent))
  const changed = {...target,rows:target.rows.with(0,{...target.rows[0],feeYen:1006})}
  stop('oneYen','TARGET_CHANGED',()=>recover('MODERN',backup,changed,outbox))
  stop('sameDay','OUTBOX_CHANGED',()=>freezeDay(changed,sent))
  const addition = {...target.rows[0],memberId:'123400001234',legacyId:'00001234',contract:'K0005'}
  const extended = {...target,rows:target.rows.concat(addition)}
  const next = freezeDay(extended)
  assert.deepEqual(next.at(-1),{id:'A/123400001234',feeYen:1005,state:'HOLD',payload:null})
  assert.equal(candidates('MODERN',extended,next).length,before)
  stop('newMember','TARGET_CHANGED',()=>recover('MODERN',backup,extended,next))
  const result = recover('MODERN',backup,target,outbox)
  assert.equal(result.mode,'LEGACY')
  const after = candidates(result.mode,target,result.history).length
  assert.equal(after,0)
  assert.deepEqual(result.history,outbox)
  assert.deepEqual(result.restored,backup)
  return {before,afterSent:afterSent.length,newMember:next.at(-1).state,stopped,
    mode:result.mode,after,retained:result.history.length,restoredHash:digest(result.restored)}
}

export async function migrationRecovery(perTenant = 10000) {
  const temp = mkdtempDisposableSync(join(tmpdir(),'AI-SE recovery-'))
  const cwd = temp.path
  const bytes = name => readFileSync(join(cwd,name))
  const hash = name => createHash('sha256').update(bytes(name)).digest('hex')
  try {
    const source = recoverySource(perTenant)
    const snapshot = digest(source)
    for (const name of ['source','backup'])
      writeFileSync(join(cwd,name),JSON.stringify(source),{flag:'wx',mode:0o600})
    const checkpoint = async options => (await run(cwd,{kind:'checkpoint',snapshot,...options}))[0]
    const middle = source.length/2
    const first = await checkpoint({initialize:true,limit:middle-1})
    assert.deepEqual(first,{from:0,to:middle-1,complete:false})
    const initialHash = hash('checkpoint')
    await checkpoint({limit:2,fault:'partial'})
    assert.equal(hash('checkpoint'),initialHash)
    const stages = readdirSync(cwd).filter(name=>name.startsWith('stage-'))
    assert.equal(stages.length,1)
    const fragment = bytes(stages[0])
    assert.ok(fragment.length)
    assert.throws(()=>JSON.parse(fragment),SyntaxError)
    await checkpoint({limit:2,fault:'lost'})
    const committed = bytes('checkpoint')
    const afterLost = JSON.parse(committed).rows.length
    assert.equal(afterLost,middle+1)
    assert.ok(fragment.equals(committed.subarray(0,Math.floor(committed.length/2))))
    const resumed = await checkpoint({})
    assert.deepEqual(resumed,{from:afterLost,to:source.length,complete:true})
    const finalHash = hash('checkpoint')
    const repeated = await checkpoint({})
    assert.deepEqual(repeated,{from:source.length,to:source.length,complete:true})
    assert.equal(hash('checkpoint'),finalHash)
    assert.equal(digest(migrate(source)),finalHash)
    const target = JSON.parse(bytes('checkpoint'))
    const {outbox,...comparison} = inspectMigration(source,target)
    const recovery = cutover(JSON.parse(bytes('backup')),target,outbox)
    const ledger = await receipts(cwd,target)
    assert.equal(hash('source'),snapshot)
    assert.equal(hash('backup'),snapshot)
    assert.equal(hash('checkpoint'),finalHash)
    assert.equal(recovery.restoredHash,snapshot)
    return {scope:'A03 合成会員・Node.js別プロセス・一時ファイル。実DB、実画面、実API、外部送信、人間の承認を含まない。',
      accepted:false,snapshot,first,partial:{retained:first.to,fragmentBytes:fragment.length},
      afterLost,resumed,repeated,finalHash,comparison,recovery,ledger}
  } finally {
    temp.remove()
  }
}

if (import.meta.main) console.log(JSON.stringify(await migrationRecovery(),null,2))

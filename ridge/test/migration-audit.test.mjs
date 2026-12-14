import test from 'node:test'
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {existsSync, mkdtempDisposableSync, readFileSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {digest, fixture, migrate} from '../lab/model.mjs'
import {inspectMigration} from '../src/migration-recovery.mjs'

function trial(t) {
  const temp = mkdtempDisposableSync(join(tmpdir(),'AI-SE A03-'))
  t.after(()=>temp.remove())
  const file = name => join(temp.path,name)
  async function run(job, failure) {
    const worker = fork(new URL('../tools/migration-worker.mjs',import.meta.url),[],{
      cwd:temp.path, execArgv:[], silent:true, timeout:30000
    })
    const replies = []
    let stderr = ''
    worker.on('message',message=>replies.push(message))
    worker.stderr.on('data',data=>{stderr += data})
    const exit = once(worker,'close')
    worker.send(job)
    const [code,signal] = await exit
    assert.equal(signal,null)
    assert.equal(code,failure ? 1 : 0,stderr)
    if (failure) assert.match(stderr,failure)
    assert.equal(replies.length,failure ? 0 : 1)
    return replies[0]
  }
  return {file,run}
}

test('A03 単独照合でも移行元のハッシュ違い、追加列、完了扱いにした末尾欠落を拒否',()=>{
  const source = fixture()
  const target = migrate(source)
  assert.deepEqual(inspectMigration(source,target).parity.differences,[])
  const extra = structuredClone(target)
  extra.rows[0].unexpected = '追加列'
  for (const bad of [
    {...target,snapshot:'0'.repeat(64)},
    extra,
    {...migrate(source,null,3),complete:true}
  ]) assert.throws(()=>inspectMigration(source,bad),assert.AssertionError)
})

test('A03 確定した再開点がない場合は初期化を要求し、二重初期化と対応表欠落で上書きしない',async t=>{
  const {file,run} = trial(t)
  const source = fixture()
  const job = {kind:'checkpoint',snapshot:digest(source),limit:2}
  const checkpoint = file('checkpoint')
  writeFileSync(file('source'),JSON.stringify(source))
  await run(job,/ENOENT/)
  assert.equal(existsSync(checkpoint),false)
  assert.deepEqual(await run({...job,initialize:true}),{from:0,to:2,complete:false})
  const before = readFileSync(checkpoint,'utf8')
  await run({...job,initialize:true,limit:4},/ALREADY_STARTED/)
  assert.equal(readFileSync(checkpoint,'utf8'),before)
  const damaged = JSON.parse(before)
  damaged.register.pop()
  writeFileSync(checkpoint,JSON.stringify(damaged))
  await run(job,/BAD_CHECKPOINT/)
  assert.equal(readFileSync(checkpoint,'utf8'),JSON.stringify(damaged))
  writeFileSync(checkpoint,before)
  assert.deepEqual(await run(job),{from:2,to:4,complete:true})
  assert.deepEqual(JSON.parse(readFileSync(checkpoint,'utf8')),migrate(source))
})

test('A03 再送ではJSONの項目順を問わず、明細の順序違い・欠落・同額の重複を拒否',async t=>{
  const {file,run} = trial(t)
  const receive = batch => run({kind:'receipt',tenant:'A',sender:'source-A',batch})
  const day = '2026-12-13', requestId = 'X1'
  const lines = ['000012340000001005','000000010000008499']
  const ledger = file('ledger-A-2026-12-13-X1')
  const missing = {day,requestId,lines:lines.slice(0,1)}
  assert.equal(await receive(missing),'COUNT_MISMATCH')
  assert.equal(await receive({day,requestId,lines,unexpected:'追加列'}),'UNEXPECTED_FIELDS')
  assert.equal(existsSync(ledger),false)
  assert.equal(await receive({lines,day,requestId}),'RECEIVED')
  const before = readFileSync(ledger,'utf8')
  assert.deepEqual(JSON.parse(before).rows,[
    {tenant:'A',memberId:'000000001234',feeYen:1005},
    {tenant:'A',memberId:'000000000001',feeYen:8499}
  ])
  assert.equal(await receive({day,requestId,lines}),'REPLAY')
  assert.equal(await receive(missing),'COUNT_MISMATCH')
  assert.equal(await receive({day,requestId,lines:lines.toReversed()}),'DETAIL_MISMATCH')
  assert.equal(await receive({day,requestId,lines:[lines[0],'000012340000008499']}),'DETAIL_MISMATCH')
  assert.equal(readFileSync(ledger,'utf8'),before)
  const damaged = JSON.parse(before)
  damaged.rows.pop()
  writeFileSync(ledger,JSON.stringify(damaged))
  assert.equal(await receive({lines,day,requestId}),'CONFLICTING_REPLAY')
  assert.equal(readFileSync(ledger,'utf8'),JSON.stringify(damaged))
})

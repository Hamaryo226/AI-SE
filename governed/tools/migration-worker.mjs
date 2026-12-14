// One private IPC request per process. All files are relative to the disposable trial.
import {existsSync, linkSync, readFileSync, renameSync, writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {advance} from '../src/migration-recovery.mjs'
import {ReceiptTrial} from '../lab/proposals/compare.mjs'

const read = path => JSON.parse(readFileSync(path,'utf8'))
const stage = 'stage-'+randomUUID()
const write = bytes => writeFileSync(stage, bytes, {flag:'wx', flush:true, mode:0o600})

function checkpoint({snapshot, initialize, limit, fault}) {
  if (initialize && existsSync('checkpoint')) throw Error('ALREADY_STARTED')
  const previous = initialize ? null : read('checkpoint')
  if (!initialize && !previous) throw Error('BAD_CHECKPOINT')
  const target = advance(read('source'), snapshot, previous, limit)
  const bytes = JSON.stringify(target)
  if (fault === 'partial') {
    write(bytes.slice(0, Math.floor(bytes.length/2)))
    process.exit(71)
  }
  write(bytes)
  // Single migration writer. Never publish a partial file.
  renameSync(stage,'checkpoint')
  if (fault === 'lost') process.exit(72)
  return {from:previous?.rows.length ?? 0, to:target.rows.length, complete:target.complete}
}

async function receive({sender, tenant, batch, wait, fault}) {
  const trial = new ReceiptTrial()
  const status = trial.receive(sender, tenant, batch)
  if (status !== 'RECEIVED') return status
  // The independent schedule admits only A/B on one specific day and request.
  const name = ['ledger',tenant,batch.day,batch.requestId].join('-')
  const {day,requestId,lines}=batch
  if(Object.keys(batch).length!==3)return 'UNEXPECTED_FIELDS'
  const bytes = JSON.stringify({sender, tenant, batch:{day,requestId,lines}, rows:trial.rows})
  write(bytes)
  if (wait) {
    process.send('ready')
    const [signal] = await once(process,'message')
    if (signal !== 'publish') throw Error('BAD_SIGNAL')
  }
  // Atomically publish the entire batch only if nobody has published this key.
  try {
    linkSync(stage, name)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    return readFileSync(name,'utf8') === bytes ? 'REPLAY' : 'CONFLICTING_REPLAY'
  }
  if (fault === 'lost') process.exit(72)
  return 'RECEIVED'
}

if (import.meta.main && process.send) {
  const [job] = await once(process,'message')
  const result = job.kind === 'checkpoint' ? checkpoint(job) : await receive(job)
  process.send(result)
  process.disconnect()
}

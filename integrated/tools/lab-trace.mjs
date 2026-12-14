import { base } from '../src/distribution.mjs'
import { labLedger, trace } from '../src/trace.mjs'
import { read } from '../src/policy.mjs'
import { join } from 'node:path'
import { repeat } from '../lab/run.mjs'
import assert from 'node:assert/strict'

const saved=read(join(base,'lab/evidence.json'))
const trial=repeat()
assert.equal(saved.inputSha256,trial.inputSha256)
assert.equal(saved.identicalNonTimingResults,trial.identicalNonTimingResults)
assert.deepEqual(saved.steps,trial.steps)
const ledger=labLedger(base)
assert.equal(trace(base,ledger).coverage,1)
console.log(JSON.stringify(ledger,null,2))

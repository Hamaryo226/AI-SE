import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {fixture,migrate} from '../ridge/lab/model.mjs'
import {prepare} from './day.mjs'
import {original} from './original.mjs'

const data = JSON.parse(readFileSync(new URL('../member-system/scenarios.json',import.meta.url)))
export function run(id,exchange = 'none') {
  const source = original(id)
  const legacy = fixture()
  if (id === 'T30') {
    const {tenant,branch,contract,legacyId,feeYen} = data.T30.add
    legacy.push({tenant,branch,contract,memberId:legacyId,feeYen})
  }
  const {rows:current,register} = migrate(legacy)
  if (id === 'T28') current.push(structuredClone(data.T28.add))
  const live = {day:'2026-12-15',generation:1,legacy,current,register}
  const initial = structuredClone(live)
  const events = [], starts = [], receipts = []
  function swap() {
    events.push('swap')
    for (const replacement of data.T30.replaceMappings) {
      const row = register.find(r => r.tenant === replacement.tenant && r.legacyId === replacement.legacyId)
      row.memberId = replacement.memberId
    }
    assert.deepEqual(live,{...initial,register:initial.register.map(r => {
      if (r.tenant === 'A' && r.legacyId === '00001234') return {...r,memberId:'000000005678'}
      if (r.tenant === 'A' && r.legacyId === '00005678') return {...r,memberId:'000000001234'}
      return r
    })})
  }
  function receive(tenant,packet) {
    receipts.push({tenant,lines:packet.lines})
  }
  function start(tenant,packet) {
    starts.push(tenant)
    receive(tenant,packet)
  }
  if (exchange === 'creation') swap()
  const batch = prepare(() => { events.push('read'); return live },source)
  let result = batch
  if (batch.handoff) {
    events.push('prepared')
    if (exchange === 'preflight') swap()
    result = batch.handoff(start)
  }
  return {id,exchange,events,prepared:batch.rows ?? null,stage:result.stage,
    differences:result.differences,starts,receipts,startCount:starts.length,
    receiptCount:receipts.length,lineCount:receipts.flatMap(r => r.lines).length}
}

if (import.meta.main) console.log(JSON.stringify({
  node:process.version,platform:process.platform,arch:process.arch,
  expected:{T30:original('T30'),T28:original('T28'),stop:{contracts:['K0001','K0005'],starts:0,receipts:0}},
  runs:[run('T30'),run('T28'),run('T30','creation'),run('T30','preflight')]
},null,2))

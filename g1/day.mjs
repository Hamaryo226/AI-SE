import {isDeepStrictEqual as equal} from 'node:util'
import {NumberMap,partnerRecord} from '../ridge/lab/model.mjs'
import {packets} from '../dispatch/day.mjs'

const byContract = (a,b) => a.contract.localeCompare(b.contract)

// Resolve every live number using the integrated model. Keep HOLD rows in the check.
function inspect({day,generation,legacy,current,register},source) {
  const numbers = new NumberMap(register)
  const rows = current.map(({tenant,branch,contract,memberId,feeYen}) => {
    const member = {tenant,branch,contract,memberId,feeYen}
    const {state,reason,record} = partnerRecord(member,numbers)
    return {tenant,branch,contract,id:memberId,old:numbers.lookupOld(member) ?? null,
      fee:feeYen,state,reason:reason ?? null,payload:record ?? null}
  }).sort(byContract)
  const expected = new Map(source.rows.map(row => [row.contract,row]))
  const differences = []
  for (const row of rows) {
    const original = expected.get(row.contract)
    if (!equal(row,original)) differences.push({contract:row.contract,expected:original,actual:row})
    expected.delete(row.contract)
  }
  for (const original of expected.values()) differences.push({contract:original.contract,expected:original})
  const oldRows = source.rows.filter(r => r.old !== null).map(r => ({
    tenant:r.tenant,branch:r.branch,contract:r.contract,memberId:r.old
  })).sort(byContract)
  const owners = legacy.map(({tenant,branch,contract,memberId}) =>
    ({tenant,branch,contract,memberId})).sort(byContract)
  const consistent = equal(oldRows,owners) && register.length === oldRows.length &&
    day === source.day && generation === source.generation
  return {plan:{day,generation,rows},differences,consistent}
}

// One synchronous local batch. No tenant callback until the whole batch is checked.
export function prepare(readLive,original) {
  const source = structuredClone(original)
  const first = inspect(readLive(),source)
  if (!first.consistent || first.differences.length) {
    return {stage:'creation',differences:first.differences}
  }
  return {
    rows:structuredClone(first.plan.rows),
    differences:first.differences,
    handoff(start) {
      const last = inspect(readLive(),source)
      if (!last.consistent || last.differences.length || !equal(last.plan,first.plan)) {
        return {stage:'preflight',differences:last.differences}
      }
      for (const [tenant,packet] of packets(first.plan)) start(tenant,packet)
      return {stage:'delivered',differences:last.differences}
    }
  }
}

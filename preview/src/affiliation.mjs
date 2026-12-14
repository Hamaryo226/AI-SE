// One observation date, own-branch display versus a same-company rule.
const id = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value)
function date(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(value)) return false
  const day = new Date(value)
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0,10) === value
}
function fields(row, keys) {
  return row && typeof row === 'object' && !Array.isArray(row) &&
    Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row,key))
}

// An unknown office can belong to one known company or another company.
// Unknown peers are indivisible by branch, even when the count exceeds one.
function possible(office, totals, unknown) {
  let values = new Set(office ? [totals.get(office) ?? 0] : [0,...totals.values()])
  for (const count of unknown) {
    const next = new Set(values)
    for (const n of values) {
      next.add(n + count)
      if (next.size > 4096) return null
    }
    values = next
  }
  return [...values].sort((a,b) => a-b)
}

export function affiliation(input) {
  if (!fields(input,['asOf','operator','observation','rule','counts','register']))
    throw Error('所属照合の入力項目を確認してください')
  const {asOf,operator,observation,rule,counts,register} = input
  if (!date(asOf) || !id(operator) || !id(observation) || !id(rule) ||
      !Array.isArray(counts) || counts.length > 128 || !Array.isArray(register) || register.length > 1024)
    throw Error('基準日、窓口、参照IDまたは件数上限を確認してください')
  const branches = new Map()
  for (const row of counts) {
    if (!fields(row,['branch','count']) || !id(row.branch) || branches.has(row.branch) ||
        !Number.isSafeInteger(row.count) || row.count < 0 || row.count > 1_000_000_000)
      throw Error('検索人数は支店ごとに1件、0〜10億人の整数で指定してください')
    branches.set(row.branch,{...row,records:[]})
  }
  if (!branches.has(operator)) throw Error('自支店の検索人数が必要です')
  for (const row of register) {
    if (!fields(row,['branch','company','from','until','ref']) || !branches.has(row.branch) ||
        !id(row.company) || !id(row.ref) || !date(row.from) || !date(row.until) || row.from >= row.until)
      throw Error('法人台帳の対象支店、法人、適用期間または参照IDを確認してください')
    const current = row.from <= asOf && asOf < row.until
    branches.get(row.branch).records.push({...row,current})
  }
  const missing = [], conflicting = [], unknown = [], totals = new Map()
  for (const row of branches.values()) {
    const companies = new Set(row.records.filter(r => r.current).map(r => r.company))
    if (companies.size > 1) conflicting.push(row.branch)
    else if (!companies.size) missing.push(row.branch)
    else row.company = companies.values().next().value
    if (row.branch === operator) continue
    if (row.company) totals.set(row.company,(totals.get(row.company) ?? 0) + row.count)
    else unknown.push(row.count)
  }
  const own = branches.get(operator)
  const gap = conflicting.length ? null : possible(own.company,totals,unknown)
  const hold = !!(missing.length || conflicting.length)
  return {
    status:hold ? 'hold' : 'resolved', asOf, operator, observation, rule,
    observed:[own.count], gap, missing, conflicting,
    limitExceeded:gap === null && !conflicting.length, evidence:[...branches.values()],
    to:'要件定義担当',
    note: (hold ? '業務担当者に基準日有効の法人台帳と移管履歴を確認する。' : '') +
      '資料と観測の差を確認し、未観測日への適用や閲覧範囲の拡大は行わない。'
  }
}

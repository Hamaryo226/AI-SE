// A07. Compare two in-memory inventories, without granting any write or execution rights.
const item = value => typeof value === 'string' && /^[A-Z][A-Z0-9-]{0,39}$/.test(value)
const actor = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(value)
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const planKeys = ['id','owner','base','patch','needs']
const currentKeys = [...planKeys,'outcome']

function requireValid(ok) {
  if (!ok) throw Error('引き継ぎの項目、担当者、版または依存関係が不正です')
}

function validate(row, current) {
  const keys = current ? currentKeys : planKeys
  requireValid(row && typeof row === 'object' && !Array.isArray(row) &&
    Object.getPrototypeOf(row) === Object.prototype &&
    Object.keys(row).every(k => keys.includes(k)) && Object.hasOwn(row,'id') && item(row.id))
  if (!current) requireValid(planKeys.every(k => Object.hasOwn(row,k)))
  const missing = key => current && (!Object.hasOwn(row,key) || row[key] === null)
  requireValid((missing('owner') || actor(row.owner)) && (missing('base') || hash(row.base)) &&
    (missing('patch') || row.patch === null || hash(row.patch)))
  if (current) requireValid(missing('outcome') || ['known','unknown'].includes(row.outcome))
  if (!missing('needs')) {
    requireValid(Array.isArray(row.needs) && new Set(row.needs).size === row.needs.length)
    for (const id of row.needs) requireValid(item(id))
  }
}

// Iterative Kosaraju traversal distinguishes members of a cycle from consumers
// of a cycle without overflowing the call stack on long handover chains.
function cycles(graph, consumers) {
  const visited = new Set(), order = [], result = new Set()
  for (const start of graph.keys()) {
    if (visited.has(start)) continue
    visited.add(start)
    const stack = [{id:start, index:0}]
    while (stack.length) {
      const top = stack.at(-1), edges = graph.get(top.id)
      if (top.index === edges.length) {
        order.push(stack.pop().id)
        continue
      }
      const next = edges[top.index++]
      if (!visited.has(next)) {
        visited.add(next)
        stack.push({id:next,index:0})
      }
    }
  }
  for (const start of order.reverse()) {
    if (!visited.delete(start)) continue
    const members = [start]
    for (const id of members) {
      for (const next of consumers.get(id)) if (visited.delete(next)) members.push(next)
    }
    if (members.length > 1 || graph.get(start).includes(start))
      for (const id of members) result.add(id)
  }
  return result
}

export function reconcile(planned, current) {
  requireValid(Array.isArray(planned) && planned.length > 0 && Array.isArray(current))
  const plan = new Map(), observed = new Map(), blocked = new Map()
  const graph = new Map(), consumers = new Map()
  function hold(id, reason) {
    if (!blocked.has(id)) blocked.set(id,new Set())
    blocked.get(id).add(reason)
  }
  for (const row of planned) {
    validate(row,false)
    requireValid(!plan.has(row.id))
    plan.set(row.id,row)
    graph.set(row.id,[])
    consumers.set(row.id,[])
  }
  for (const row of current) {
    validate(row,true)
    if (!observed.has(row.id)) observed.set(row.id,[])
    observed.get(row.id).push(row)
    if (!plan.has(row.id)) hold(row.id,'計画外')
    if (observed.get(row.id).length > 1) hold(row.id,'同一箇所の重複')
    if (row.outcome !== 'known') hold(row.id,'結果不明')
  }
  // Only the planned dependencies define the trusted scope. An edited list
  // cannot remove a hold or expand the set of items eligible for inspection.
  for (const [id,before] of plan) {
    const required = new Set(before.needs)
    for (const dependency of required) {
      if (!plan.has(dependency)) {
        hold(id,'前提が計画外')
        continue
      }
      graph.get(id).push(dependency)
      consumers.get(dependency).push(id)
    }
    if (!observed.has(id)) hold(id,'現況なし')
    for (const row of observed.get(id) ?? []) {
      if (!row.owner) hold(id,'所有者不明')
      else if (row.owner !== before.owner) hold(id,'所有者変更')
      if (!row.base) hold(id,'基準版不明')
      else if (row.base !== before.base) hold(id,'基準版変更')
      if (!Object.hasOwn(row,'patch')) hold(id,'差分不明')
      else if (row.patch !== before.patch) hold(id,'差分変更')
      if (!row.needs) hold(id,'前提不明')
      else if (row.needs.length !== required.size || row.needs.some(k => !required.has(k)))
        hold(id,'前提変更')
    }
  }
  const cyclic = cycles(graph,consumers)
  for (const id of cyclic) hold(id,'循環参照')
  const queue = [...blocked.keys()]
  for (const id of queue) {
    for (const next of consumers.get(id) ?? []) {
      if (cyclic.has(next)) continue
      if (!blocked.has(next)) queue.push(next)
      hold(next,'前提が保留')
    }
  }
  return {
    inspect:[...plan.keys()].filter(id => !blocked.has(id)).sort(),
    hold:[...blocked.keys()].sort().map(id => ({id,reasons:[...blocked.get(id)].sort()}))
  }
}

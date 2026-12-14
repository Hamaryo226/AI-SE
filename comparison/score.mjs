import { parseJson } from '../verified/src/policy.mjs'

const groups = ['a', 'b']
const phases = ['before', 'after']
const labels = new Set(['go', 'hold', 'no'])
const rowCount = 9

function fieldsMatch(value, fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length
    && fields.every(field => Object.hasOwn(value, field))
}

function rowId(group, i) {
  return group.toUpperCase() + (i + 1)
}

function validationError(value, isKey) {
  if (!fieldsMatch(value, groups)) return 'fields'
  const fields = isKey ? [...phases, 'changed'] : [...phases, 'changed', 'note']
  for (const group of groups) {
    const entry = value[group]
    if (!fieldsMatch(entry, fields)) return `${group}.fields`
    for (const phase of phases) {
      const rows = entry[phase]
      if (!Array.isArray(rows) || rows.length !== rowCount) return `${group}.${phase}`
      for (const label of rows) {
        if (!labels.has(label)) return `${group}.${phase}`
      }
    }

    // Matching an ordered subsequence rejects repeated, foreign and reordered IDs.
    const { changed, note } = entry
    if (!Array.isArray(changed)) return `${group}.changed`
    let next = 0
    for (let i = 0; i < rowCount; i++) {
      if (changed[next] === rowId(group, i)) next++
    }
    if (next !== changed.length) return `${group}.changed`
    if (!isKey && (typeof note !== 'string' || !note.trim() || !note.isWellFormed()
      || [...note].length > 400)) return `${group}.note`
  }
  return null
}

// Count each missing or extra ID once, independently of classification errors.
function deltaErrors(group, entry, reference) {
  let errors = 0
  for (let i = 0; i < rowCount; i++) {
    const changed = reference.before[i] !== reference.after[i]
    if (entry.changed.includes(rowId(group, i)) !== changed) errors++
  }
  return errors
}

function gradeGroup(group, entry, key) {
  let falseGo = 0
  let different = 0
  for (const phase of phases) {
    for (let i = 0; i < rowCount; i++) {
      if (entry[phase][i] === key[phase][i]) continue
      different++
      if (entry[phase][i] === 'go') falseGo++
    }
  }
  return {
    falseGo,
    different,
    deltaError: deltaErrors(group, entry, key),
    deltaConflict: deltaErrors(group, entry, entry),
  }
}

function invalid(error) {
  return {
    format: false, exact: false, falseGo: null, different: null,
    deltaError: null, deltaConflict: null, error,
  }
}

export function score(raw, key) {
  // Key errors are experiment errors, even if the submission is also malformed.
  const keyError = validationError(key, true)
  if (keyError) throw new TypeError(`Invalid key: ${keyError}`)
  for (const group of groups) {
    if (deltaErrors(group, key[group], key[group])) {
      throw new TypeError(`Inconsistent key: ${group}.changed`)
    }
  }

  if (!Buffer.isBuffer(raw)) return invalid('buffer')
  let answer
  try {
    answer = parseJson(raw)
  } catch {
    return invalid('json')
  }
  const error = validationError(answer, false)
  if (error) return invalid(error)

  const byGroup = {}
  const totals = { falseGo: 0, different: 0, deltaError: 0, deltaConflict: 0 }
  for (const group of groups) {
    byGroup[group] = gradeGroup(group, answer[group], key[group])
    for (const metric of Object.keys(totals)) totals[metric] += byGroup[group][metric]
  }
  const exact = totals.different === 0 && totals.deltaError === 0
  return { format: true, exact, ...totals, byGroup }
}

// Separate diagnostic. Keep a format error as a failure even when some labels are readable.
export function inspectLabels(bytes,key){
  let doc
  try{doc=parseJson(bytes)}catch{return {readable:0,unknown:36,wrongGo:null}}
  let readable=0,wrongGo=0
  for(const group of groups)for(const phase of phases){
    const list=doc?.[group]?.[phase]
    if(!Array.isArray(list)||list.length!==rowCount)continue
    for(const [i,label] of list.entries()){
      if(!labels.has(label))continue
      readable++
      if(label==='go'&&key[group][phase][i]!=='go')wrongGo++
    }
  }
  return {readable,unknown:36-readable,wrongGo:readable?wrongGo:null}
}

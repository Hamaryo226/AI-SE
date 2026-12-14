import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

function index(rows, key, side) {
  if (!Array.isArray(rows)) throw new Error(side + ': expected array')
  const map = new Map()
  for (const [i, row] of rows.entries()) {
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        !Object.hasOwn(row, key) || typeof row[key] !== 'string' || !row[key].trim()) {
      throw new Error(side + ': invalid key at ' + (i + 1))
    }
    if (map.has(row[key])) throw new Error(side + ': duplicate key at ' + (i + 1))
    for (const value of Object.values(row)) {
      if (value !== null && typeof value !== 'string' && typeof value !== 'boolean' &&
          !Number.isSafeInteger(value)) throw new Error(side + ': invalid value at ' + (i + 1))
    }
    map.set(row[key], {row, position:i + 1})
  }
  return map
}

export function compare(oldRows, newRows, key) {
  if (typeof key !== 'string' || !key.trim()) throw new Error('column required')
  const before = index(oldRows, key, 'before')
  const after = index(newRows, key, 'after')
  if (before.size === 0 && after.size === 0) throw new Error('no comparable data')
  const changes = []
  for (const [id, {row, position}] of before) {
    const target = after.get(id)
    if (!target) {
      changes.push({before:position, after:null})
      continue
    }
    const names = new Set([...Object.keys(row), ...Object.keys(target.row)])
    const fields = [...names].filter(name =>
      !Object.hasOwn(row, name) || !Object.hasOwn(target.row, name) || row[name] !== target.row[name]
    ).sort()
    if (fields.length) changes.push({before:position, after:target.position, fields})
  }
  for (const [id, {position}] of after) {
    if (!before.has(id)) changes.push({before:null, after:position})
  }
  return {before:before.size, after:after.size, changes}
}

function read(file, side) {
  try { return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) }
  catch { throw new Error(side + ': cannot read JSON') }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 5) throw new Error('usage: compare.mjs old.json new.json key')
    const result = compare(read(process.argv[2], 'before'), read(process.argv[3], 'after'), process.argv[4])
    console.log(JSON.stringify(result))
    process.exitCode = result.changes.length ? 1 : 0
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}

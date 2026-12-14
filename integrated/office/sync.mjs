import { writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { controlBytes } from '../src/policy.mjs'
import { synchronize } from './synchronization.mjs'

function main(args) {
  const [authority, source, plan, destination] = args
  if (args.length !== 4 || !['excel', 'structured'].includes(authority) ||
      !destination || [source,plan,destination].some(p => /^[\\/]{2}/.test(p))) {
    throw new Error('node office/sync.mjs excel|structured 入力ブック 計画.json 新規出力先')
  }
  const extension = extname(source).toLowerCase()
  if (!['.xlsx', '.xlsm'].includes(extension) ||
      extname(destination).toLowerCase() !== (authority === 'excel' ? '.json' : extension)) {
    throw new Error('入出力拡張子を確認してください')
  }
  const book = () => controlBytes(source,64*1024*1024)
  const original = book(), config = controlBytes(plan)
  if (!original || !config) throw new Error('入力または計画がありません')
  const { output, report } = synchronize(authority, original, config)
  if (!original.equals(book()) || !config.equals(controlBytes(plan))) throw new Error('照合中に入力が変わりました')
  writeFileSync(destination, output, { flag: 'wx', mode: 0o600, flush: true })
  console.log(JSON.stringify(report))
}
try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error.code === 'EEXIST' ? '出力先が既に存在します' :
    error.code || error.name !== 'Error' ? '入力または出力を確認してください' : error.message)
  process.exitCode = 1
}

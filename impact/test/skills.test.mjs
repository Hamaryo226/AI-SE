import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve, relative, dirname, isAbsolute } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { compare } from '../skills/ai-se-migration/scripts/compare.mjs'

const base = resolve(import.meta.dirname, '..')
const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
const skills = readdirSync(join(base, 'skills'))
const names = /^ai-se-[a-z0-9]+(?:-[a-z0-9]+)*$/

test('配布対象のスキルは独立した説明と自己完結した相対参照を持つ', () => {
  const descriptions = new Set()
  assert.ok(skills.includes('ai-se-skill-factory'))
  for (const name of skills) {
    assert.match(name, names)
    assert.ok(name.length <= 64)
    const root = join(base, 'skills', name)
    const entry = join(root, 'SKILL.md')
    const meta = read(entry).match(/^---\nname: (.+)\ndescription: (.+)\n---\n/)
    assert.ok(meta, name)
    assert.equal(meta[1], name)
    assert.ok(meta[2].length <= 1024 && !/[:#<>]/.test(meta[2]), name)
    assert.ok(!descriptions.has(meta[2]), name)
    descriptions.add(meta[2])
    const seen = new Set()
    function visit(file) {
      if (seen.has(file)) return
      const local = relative(root, file)
      assert.ok(!isAbsolute(local) && !local.startsWith('..'), local)
      seen.add(file)
      const content = read(file)
      if (!file.endsWith('.md')) return
      for (const [, link] of content.matchAll(/\]\(([^)]+)\)/g)) {
        if (!link.startsWith('https://')) visit(resolve(dirname(file), link.split('#')[0]))
      }
    }
    visit(entry)
    for (const item of readdirSync(root, {recursive:true, withFileTypes:true})) {
      if (item.isDirectory()) continue
      const file = join(item.parentPath, item.name)
      assert.ok(item.isFile() && seen.has(file), 'unlinked resource: '+file)
    }
  }
})

test('役割メタデータを製品別に変換してもスキル名や他の役割と競合しない', () => {
  const descriptions = new Set()
  const list = readdirSync(join(base, 'roles'))
  assert.ok(list.includes('ai-se-reviewer.md'))
  for (const file of list) {
    const name = file.replace(/\.md$/, '')
    assert.match(name, names)
    assert.ok(!skills.includes(name), file)
    const [heading, description] = read(join(base, 'roles', file)).split('\n').filter(s => s.trim())
    assert.match(heading, /^# .+/)
    assert.ok(description?.trim() && !description.startsWith('#') && !descriptions.has(description), file)
    descriptions.add(description)
  }
})

test('移行突合は明細の順番と列の順番から独立し、先頭ゼロを維持する', () => {
  const source = [{id:'0001', amount:75}, {id:'1', amount:25}, {id:'__proto__', amount:0}]
  const other = source.map(({id, amount}) => ({amount, id})).reverse()
  assert.deepEqual(compare(source, other, 'id'), {before:3, after:3, changes:[]})
  other[1].amount = 75
  other[2].amount = 25
  assert.deepEqual(compare(source, other, 'id').changes, [
    {before:1, after:3, fields:['amount']}, {before:2, after:2, fields:['amount']}
  ])
})

test('同じ件数と合計でもキーの欠落・追加、型の変化、nullと欠落を検出する', () => {
  const source = [{id:'A', void:null, sum:1}, {id:'B', sum:2}]
  const other = [{id:'C', sum:2}, {id:'A', sum:'1'}]
  assert.deepEqual(compare(source, other, 'id').changes, [
    {before:1, after:2, fields:['sum','void']},
    {before:2, after:null}, {before:null, after:1}
  ])
})

test('照合不能なデータを一致と判定せず、値も例外に含めない', () => {
  const secret = 'private-record'
  const a = {id:secret}
  for (const rows of [[a,a], [{}], [{id:'  '}], [{id:12}], [{...a, value:0.1}],
    [{...a, code:{}}], [{...a, key:2**53}], null, [null], []]) {
    assert.throws(() => compare(rows, [], 'id'), e => !e.message.includes(secret))
    assert.throws(() => compare([], rows, 'id'), e => !e.message.includes(secret))
  }
})

test('突合CLIは一致・差異・入力エラーの終了値を区別し、JSONの値を出力しない', t => {
  const dir = mkdtempSync(join(tmpdir(), '照合 試験 '))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  const script = join(base, 'skills', 'ai-se-migration', 'scripts', 'compare.mjs')
  const old = '[{"id":"private-record","amount":500}]'
  writeFileSync(join(dir, '旧.json'), '\uFEFF'+old)
  for (const [input, status] of [[old, 0], [old.replace('500','501'), 1], [old.slice(0,-1), 2]]) {
    writeFileSync(join(dir, '新.json'), input)
    const run = spawnSync(process.execPath, [script, '旧.json', '新.json', 'id'], {cwd:dir, encoding:'utf8'})
    assert.equal(run.status, status, run.stderr)
    assert.doesNotMatch(run.stderr+run.stdout, /private-record|500|501/)
    if (status !== 2) assert.equal(JSON.parse(run.stdout).changes.length, status)
  }
})

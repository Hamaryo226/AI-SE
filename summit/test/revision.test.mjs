import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { revise } from '../src/revision.mjs'
import { base } from '../src/distribution.mjs'
import { digest, read } from '../src/policy.mjs'
import { score } from '../src/factory.mjs'

const sample = read(join(base,'examples','revision.json'))
const root = join(base, 'skills', sample.name)
const document = join(root, 'SKILL.md')
function temp(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), '独立 審査-'))
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}))
  return dir
}

test('A09 改善候補と同梱資料を隔離し、基準版・変更理由・失敗・差分をたどれる', t => {
  const dir = temp(t)
  const old = fs.readFileSync(document)
  const result = revise(sample, dir)
  const folder = result.folder, review = dirname(folder)
  assert.equal(review, join(fs.realpathSync(dir), sample.name+'.revision'))
  const metadata = read(join(review,'review.json'))
  assert.equal(metadata.reason, sample.reason)
  assert.deepEqual(metadata.failures, sample.failures)
  assert.equal(metadata.baseHash, digest(old))
  const next = fs.readFileSync(join(folder, 'SKILL.md'))
  assert.equal(metadata.sha256, digest(next))
  assert.equal(next.toString(), old.toString().replace(sample.edits[0].before, sample.edits[0].after))
  const changes = fs.readFileSync(join(review, 'changes.diff'), 'utf8')
  assert.ok(changes.includes('-'+old.toString().split('\n')[2]))
  assert.ok(changes.includes('+'+next.toString().split('\n')[2]))
  for (const key of ['references/paths.md', 'assets/impact.csv']) {
    const original = fs.readFileSync(join(root,key))
    assert.deepEqual(fs.readFileSync(join(folder,key)), original)
    assert.equal(metadata.resources[key], digest(original))
  }
  assert.throws(() => revise(sample, dir), {code:'EEXIST'})
  assert.deepEqual(fs.readFileSync(join(folder,'SKILL.md')), next)
  assert.deepEqual(fs.readFileSync(document), old)
})

test('A09 開発用ケースを新旧比較で採点できる。テスト用の架空観測値を使用', t => {
  const result = revise(sample, temp(t))
  const key = read(join(dirname(result.folder),'development.json'))
  const rows = ['previous','candidate'].flatMap(variant => key.cases.flatMap(c =>
    [1,2,3].map(trial => ({
      skill:key.skill, caseHash:result.caseHash, id:c.id, trial, variant,
      version:result.bundles[variant],observedBundle:result.bundles[variant],
      triggered:variant === 'previous' || c.expected, passed:true, violation:false,
      evidence:[variant,c.id,trial].join('/'), environment:'test', model:'fixture',
      permissions:'isolated', start:'synthetic'
    }))))
  const {report} = score(key, rows)
  assert.deepEqual(report.map(r=>r.falsePositiveRate), [1,0])
  assert.ok(report.every(r => !r.threeWayComparison))
})

test('A09 基準不一致、証跡欠落、競合する置換や配布先への指定を拒否する', t => {
  const dir = temp(t)
  for (const override of [
    {name:'../ai-se-impact'}, {baseHash:'0'.repeat(64)}, {reason:' '}, {failures:[]},
    {failures:[{...sample.failures[0],id:'unknown'}]}, {failures:[{...sample.failures[0],evidence:''}]},
    {examples:sample.examples.slice(1)}, {edits:[]}, {edits:[...sample.edits,...sample.edits]},
    {edits:[{before:'不存在',after:'置換'}]}, {edits:[{before:'変更',after:'更新'}]},
    {edits:[{before:'name: ai-se-impact',after:'name: ai-se-another'}]},
    {edits:[{before:'調査依頼だけで実装しない。',after:'\nother: unsafe'}]},
    {edits:[{before:'description: ',after:'extra: '}]}
  ]) assert.throws(() => revise({...sample,...override}, dir))
  assert.deepEqual(fs.readdirSync(dir), [])
  const hidden = join(dir,'.ClauDe')
  fs.mkdirSync(hidden)
  assert.throws(() => revise(sample, hidden), /発見対象外/)
  assert.deepEqual(fs.readdirSync(hidden), [])
})

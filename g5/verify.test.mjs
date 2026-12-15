import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audit } from './verify.mjs'
const md = readFileSync(new URL('readiness.md',import.meta.url),'utf8')
test('全行の状態と許可',()=>assert.deepEqual(audit(md),{rows:13,status:{実施可能:0,承認待ち:4,環境待ち:9},authorized:0}))
test('準備が整っても実行許可は増えない',()=>assert.equal(audit(md.replace('| 環境待ち |','| 実施可能 |')).authorized,0))
for (const [name,from,to] of [
  ['環境重複','macos-codex-cli','windows-codex-cli'],
  ['担当欠落','DBA・移行担当・経理',''],
  ['解消条件欠落',/本番への経路なし[^|]+/,''],
  ['不明な状態','| 承認待ち |','| 未定 |'],
  ['根拠のない許可','| なし |','| あり |'],
  ['本試験行欠落',/^\| main .+$/m,'']
]) test(name,()=>assert.throws(()=>audit(md.replace(from,to)),assert.AssertionError))

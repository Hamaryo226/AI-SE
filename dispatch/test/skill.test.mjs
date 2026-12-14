import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstatSync, readdirSync, readFileSync} from 'node:fs'
import {posix, resolve} from 'node:path'
import test from 'node:test'
import {fileURLToPath} from 'node:url'

const original = new URL('../../preview/skills/ai-se-migration/', import.meta.url)
const proposal = new URL('../proposal/ai-se-migration/', import.meta.url)
const script = 'scripts/compare.mjs'
const files = ['SKILL.md', 'references/compare.md', script]
const hash = value => createHash('sha256').update(value).digest('hex')
const baseline = 'f9e6c5bbe3f0ee22cf474382c8e0308b409d65d8382ecac6a1597888d3d23c3e'

function readBundle(root) {
  const result = new Map()
  for (const dir of ['', 'references/', 'scripts/']) {
    const path = resolve(fileURLToPath(root), dir)
    assert.ok(lstatSync(path).isDirectory(), dir)
    const expected = files.filter(f => f.startsWith(dir)).map(f => f.slice(dir.length).split('/')[0])
    assert.deepEqual(readdirSync(path).sort(), expected)
  }
  for (const file of files) {
    const path = new URL(file, root)
    const stat = lstatSync(path)
    assert.ok(stat.isFile() && stat.nlink === 1, file)
    const data = readFileSync(path)
    assert.ok(data.equals(Buffer.from(data.toString('utf8'))), file)
    result.set(file, data.toString('utf8'))
  }
  return result
}

function checkLinks(bundle) {
  const seen = new Set(['SKILL.md'])
  for (const from of seen) {
    if (!from.endsWith('.md')) continue
    for (const [,url] of bundle.get(from).matchAll(/\]\(([^)\n]*)\)/g)) {
      assert.match(url, /^(?!\/)[\w./-]+$/)
      const to = posix.join(posix.dirname(from), url)
      assert.ok(bundle.has(to), '参照先なし・範囲外')
      seen.add(to)
    }
  }
  assert.deepEqual(seen, new Set(bundle.keys()), '参照されない資料')
}

function checkRevision(candidate) {
  const prior = readBundle(original)
  assert.equal(hash(JSON.stringify(files.map(f => [f, hash(prior.get(f))]))), baseline)
  for (const file of files.slice(1)) assert.equal(hash(candidate.get(file)), hash(prior.get(file)), file)
  const text = candidate.get('SKILL.md')
  assert.match(text, /^移行後の連携を追記した未採用案 ｜/m)
  const addition = text.match(/^## 移行後も旧キーで連携する場合\n[\s\S]*?(?=^## 報告と再開\n)/m)?.[0]
  assert.ok(addition)
  const restored = text.replace(addition, '').replace(
    /^移行後の連携を追記した未採用案 ｜/m, '0.16.1 第3稿 審査候補 ｜')
  assert.equal(hash(restored), hash(prior.get('SKILL.md')), '既存規則・例の変更')
  // 原版の架空例とは分けて、新規の節だけを検査する。隠しコメントや言い換えの追記も拒む。
  assert.doesNotMatch(addition.normalize('NFKC'), /[a-z0-9]|設問|正答|採点|配点|答案|追試|解答|問題文|[\p{Cf}<>]/iu)
  assert.equal(hash(addition), '79f04d9893c5d19966bfb29037f2a9acc5ec0b5321fb3daaeb3d77b60065da68')
}

test('移行手順の同梱物は相対参照だけで到達でき、欠落・逸脱・孤立を拒む', () => {
  const data = readBundle(proposal)
  checkLinks(data)
  for (const path of ['../outside.md', 'references/missing.md', 'https://example.invalid/', script]) {
    const changed = new Map(data).set('SKILL.md', data.get('SKILL.md').replace('references/compare.md', path))
    assert.throws(() => checkLinks(changed))
  }
})

test('移行手順の読取範囲・承認・停止時間・判定順と突合の入出力を原版と照合する', () => {
  const data = readBundle(proposal)
  checkRevision(data)
  for (const [from, to] of [
    ['調査は読取のみ', '調査で変更可'],
    ['見送り、保留', '保留、見送り'],
    ['上限と等しければ時間条件は充足', '上限以上で見送り'],
    ['結果不明の操作は確認まで再試行しない', '結果不明なら再試行する'],
    ['供給元・版が不明', '供給元・版が既知']
  ]) {
    const changed = new Map(data).set('SKILL.md', data.get('SKILL.md').replace(from, to))
    assert.throws(() => checkRevision(changed), /既存規則・例の変更/)
  }
  assert.throws(() => checkRevision(new Map(data).set(script, data.get(script) + '\n// altered')))
})

test('移行手順の追加節に案件固有値・設問・答えや無断の追記を許さない', () => {
  const data = readBundle(proposal)
  for (const extra of ['設問の転記', '正答と配点', '仮番号Ｘ４２', 'この行だけは再送する']) {
    const changed = new Map(data).set('SKILL.md', data.get('SKILL.md').replace('初回切替と', extra + '。初回切替と'))
    assert.throws(() => checkRevision(changed))
  }
})

test('移行突合は読取専用。帰属列を落とすと見えない取り違えと、入力不備を区別する', async () => {
  const data = readBundle(proposal)
  checkRevision(data)
  const {compare} = await import(new URL(script, proposal))
  const fixed = rows => Object.freeze(rows.map(row => Object.freeze(row)))
  const a = fixed([{key:'01', units:7, owner:'left'}, {key:'1', units:7, owner:'right'}])
  const b = fixed(a.map(({key, ...row}, i) => ({key:a[1-i].key, ...row})))
  const project = rows => fixed(rows.map(({key, units}) => ({key, units})))
  assert.deepEqual(compare(project(a), project(b), 'key').changes, [])
  assert.deepEqual(compare(a, b, 'key').changes, [
    {before:1, after:2, fields:['owner']}, {before:2, after:1, fields:['owner']}
  ])
  assert.deepEqual(compare(a, fixed([a[1]]), 'key').changes, [{before:1, after:null}])
  assert.throws(() => compare(a, fixed([b[0], b[0]]), 'key'), /duplicate key/)
  assert.throws(() => compare([], [], 'key'), /no comparable data/)
  assert.deepEqual(readBundle(proposal), data)
})

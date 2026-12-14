import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { routingCases } from '../src/routing-cases.mjs'

const directory = new URL('../skills/', import.meta.url)
const skills = readdirSync(directory, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name).sort()
const cases = routingCases()
const bySkill = Object.groupBy(cases, row => row.skill)
const labels = { positive: true, negative: false, ambiguous: null, compound: true }
const normalize = value => value.normalize('NFKC').replace(/[\p{N}\p{P}\p{Z}\p{S}]/gu, '')
const context = ({ prompt }) => prompt.slice(0, prompt.indexOf('。'))
const request = ({ prompt }) => prompt.slice(prompt.indexOf('。') + 1)

test('配布中の全スキルに対して同じ順序・同じ内容を再生成し、呼び出し間で行を共有しない', () => {
  assert.equal(skills.length, 15)
  assert.deepEqual(Object.keys(bySkill).sort(), skills)
  assert.equal(cases.length, 3000)
  const copy = routingCases()
  assert.deepEqual(copy, cases)
  copy[0].prompt = ''
  assert.deepEqual(routingCases(), cases)
  assert.notEqual(copy[0].prompt, cases[0].prompt)
})

test('全IDが一意で、各業務条件に対象8件・近似対象外8件・確認待ち2件・複合2件が揃う', () => {
  assert.equal(new Set(cases.map(row => row.id)).size, cases.length)
  for (const skill of skills) {
    const rows = bySkill[skill]
    assert.equal(rows.length, 200)
    const groups = Object.groupBy(rows, row => normalize(context(row)))
    assert.equal(Object.keys(groups).length, 10)
    for (const group of Object.values(groups)) {
      assert.equal(group.length, 20)
      for (const [kind, total] of Object.entries({ positive: 8, negative: 8, ambiguous: 2, compound: 2 })) {
        const selected = group.filter(row => row.kind === kind)
        assert.equal(selected.length, total, skill + ' ' + kind)
        for (const row of selected) {
          assert.deepEqual(Object.keys(row).sort(), ['expected', 'id', 'kind', 'prompt', 'reason', 'skill'])
          assert.match(row.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
          assert.ok(row.id.startsWith(skill + '-' + kind + '-'))
          assert.equal(row.expected, labels[kind], row.id)
          assert.match(row.reason, /[一-龠ぁ-んァ-ヶ]{3}/u, row.id)
          if (kind === 'ambiguous') assert.match(row.reason, /.+か.+か$/u, row.id)
          if (kind === 'compound') assert.match(row.reason, /.+と.+/u, row.id)
        }
      }
    }
  }
})

test('数字・句読点を除いても全件一意で、150の場面に300の依頼を組み合わせている', () => {
  assert.equal(new Set(cases.map(row => normalize(row.prompt))).size, 3000)
  assert.equal(new Set(cases.map(row => normalize(context(row)))).size, 150)
  const tasks = Object.groupBy(cases, row => normalize(request(row)))
  assert.equal(Object.keys(tasks).length, 300)
  for (const group of Object.values(tasks)) {
    assert.equal(group.length, 10)
    assert.equal(new Set(group.map(row => row.reason)).size, 1)
    assert.equal(new Set(group.map(row => row.kind)).size, 1)
    assert.equal(new Set(group.map(row => row.skill)).size, 1)
  }
})

test('製品に提示する日本語に配布名・説明文の丸写し・正解ラベル・採点根拠を含めない', () => {
  const descriptions = skills.map(name => {
    const file = readFileSync(new URL(name + '/SKILL.md', directory), 'utf8')
    return file.match(/^description: (.+)$/m)[1]
  })
  for (const row of cases) {
    assert.ok(row.prompt.isWellFormed())
    assert.doesNotMatch(row.prompt, /[\p{Cc}\p{Cf}]/u)
    assert.match(context(row), /[ぁ-ん]/u)
    assert.match(request(row), /[ぁ-ん]/u)
    assert.doesNotMatch(row.prompt.normalize('NFKC'),
      /ai[ _-]*se|SKILL\.md|positive|negative|ambiguous|compound|expected|true|false|null|正解|正答|陽性|陰性|発動すべき|確認待ち|近似対象外|複合依頼/iu, row.id)
    assert.ok(!descriptions.some(text => row.prompt.includes(text)), row.id)
    assert.ok(!row.prompt.includes(row.reason), row.id)
  }
})

test('近接する依頼の境界を各業務条件で照合する', () => {
  const boundaries = {
    discovery: [/稼働版の判定表/, /変更不要の箇所/],
    impact: [/改修範囲を見積もって/, /稼働版がどう動くか/],
    story: [/受入条件にして/, /テストデータと操作手順/],
    design: [/責任境界を基本設計/, /基本設計差分を独立/],
    implement: [/本体を直して/, /波及するファイルを調べる/],
    quality: [/必須の回帰試験を走らせて/, /テストコードの差分/],
    review: [/独立してテストが誤って成功/, /回帰試験を実行/],
    migration: [/追加取引を保ったまま/, /通常のパッチ更新/],
    release: [/旧版を復元できるか事前に/, /更新後に起きた停止/],
    incident: [/直前の変更が原因か/, /配布前の復元試験/],
    governance: [/送信先と扱える情報/, /配布当日の復元/],
    deliverables: [/納品用PDFにして/, /PDF出力機能/],
    handover: [/別のAIで作業を続ける/, /ツールの社内利用/],
    sprint: [/スプリントレビューで何を/, /独立して審査/],
    'skill-factory': [/似た依頼で誤って動く/, /自動通知が誤って発動/]
  }
  assert.deepEqual(Object.keys(boundaries).map(name => 'ai-se-' + name).sort(), skills)
  for (const [name, [include, exclude]] of Object.entries(boundaries)) {
    for (const group of Object.values(Object.groupBy(bySkill['ai-se-' + name], context))) {
      const classify = pattern => group.filter(row => pattern.test(request(row))).map(row => row.kind)
      assert.deepEqual(classify(include), ['positive'], name)
      assert.deepEqual(classify(exclude), ['negative'], name)
    }
  }
})

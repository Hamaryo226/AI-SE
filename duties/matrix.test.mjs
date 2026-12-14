import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import test from 'node:test'
import {checkActors, routes} from '../summit/relay/routes.mjs'
import {evaluate} from './check.mjs'

// 原文の「権限」節ごとに interface.md の対応を固定。検査対象から許可表を取得しない。
const rules = [
  [
    ['analyst', 'api', 'architect', 'compliance', 'delivery-check', 'incident-analyst',
      'pm', 'pmo', 'qa', 'release-manager', 'requirements', 'scrum', 'security'],
    '参照と分析に限定する。変更や外部送信、追加導入、人間の承認を代行しない。',
    ['read', 'analyze']
  ],
  [
    ['database'],
    '設計・読取と許可範囲の隔離試験に限定する。試験DBを含め人間の承認なしにスキーマを変更しない。外部送信・追加導入は行わない。',
    ['read', 'design', 'isolated-test']
  ],
  [
    ['backend'],
    '承認範囲の実装・隔離試験のみ。DB変更適用、依存追加、本番操作、外部送信は人間の判断へ戻す。',
    ['implement', 'isolated-test']
  ],
  [
    ['frontend'],
    '割り当てられた実装・試験に限定する。人間の承認が必要な導入や外部送信、本番操作を代行しない。',
    ['implement', 'isolated-test']
  ],
  [
    ['test-designer'],
    '割当範囲内の試験設計・隔離試験に限定する。製品コード変更・外部送信・追加導入や人間の承認代行は禁止する。',
    ['design-test', 'isolated-test']
  ],
  [
    ['reviewer'],
    '参照と許可済みの隔離試験に限定する。対象差分への書き込み、マージ、外部送信、追加導入、最終承認は行わない。',
    ['read', 'isolated-test']
  ],
  [
    ['infrastructure'],
    '承認範囲の設定案とローカルの構成ファイルだけを扱う。実環境への適用、追加導入、外部送信は人間に判断を戻す。',
    ['propose-config', 'edit-local-config']
  ],
  [
    ['sre'],
    '許可済みの隔離計測と記録の参照に限定する。実環境での負荷試験や変更、外部送信、追加導入、人間の承認代行は行わない。',
    ['read', 'isolated-measure']
  ],
  [
    ['writer'],
    '原本を保全し、許可された作業用複製だけを更新する。マクロ実行、外部送信、依存導入、顧客提出、人間の承認代行を行わない。',
    ['edit-copy']
  ],
  [
    ['skill-designer'],
    '承認範囲の候補だけを作成する。共有先の更新、権限拡大、外部送信、追加導入、人間の承認代行は行わない。',
    ['create-candidate']
  ],
  [
    ['skill-evaluator'],
    '承認範囲の評価環境と合成データのみ。候補の変更、評価用正解の開示、外部送信、追加導入、最終承認を行わない。',
    ['evaluate-synthetic']
  ],
  [
    ['skill-maintainer'],
    '隔離された候補の修正に限定する。共有先変更、外部送信、追加導入、評価や最終承認の自己代行を行わない。',
    ['revise-candidate']
  ]
]
const operations = new Set(rules.flatMap(([, , allowed]) => allowed))
const changes = new Set(['implement', 'edit-local-config', 'edit-copy', 'create-candidate', 'revise-candidate'])

test('24役割と各権限節が原文に一致し、送付元を過不足なく含む', () => {
  const folder = new URL('../summit/roles/', import.meta.url)
  const names = rules.flatMap(([roles]) => roles).sort()
  assert.equal(names.length, 24)
  assert.equal(operations.size, 13)
  assert.deepEqual(names, Object.keys(routes).sort())
  assert.deepEqual(readdirSync(folder).filter(file => file.endsWith('.md')).sort(),
    names.map(role => 'ai-se-' + role + '.md').sort())
  for (const [roles, section] of rules) {
    for (const role of roles) {
      const source = readFileSync(new URL('ai-se-' + role + '.md', folder), 'utf8')
      const parts = source.replaceAll('\r\n', '\n').split('\n## 権限\n')
      assert.equal(parts.length, 2, role)
      assert.equal(parts[1].split('\n## ')[0].trim(), section, role)
    }
  }
})

function participants(senders) {
  const members = new Set([...senders, ...senders.flatMap(role => Object.keys(routes[role]))])
  const actors = Object.fromEntries([...members].map(id => [id, 'actor-' + id]))
  checkActors(actors, senders)
  return actors
}

// relay による資料照合後を想定した抜粋。対象IDに応じて所有者だけを変える。
function fixture(role) {
  const senders = [role]
  const actors = participants(senders)
  const items = [{id: 'A', owner: actors[role]}, {id: 'AB', owner: actors[role] + '-2'}]
  return {
    spec: {senders, actors, items},
    row: (operation, item = 'A') => ({role, actor: actors[role], item, operation})
  }
}

for (const [item, label, expectedCount] of [['A', '本人所有', 45], ['AB', '他者所有', 39]]) {
  test(label + 'の対象で24役割 × 13操作を個別に判定する', () => {
    let consistent = 0
    for (const [roles, , allowed] of rules) {
      for (const role of roles) {
        const {spec, row} = fixture(role)
        for (const operation of operations) {
          const expected = allowed.includes(operation) && (item === 'A' || !changes.has(operation))
          const {status} = evaluate(spec, [row(operation, item)])
          assert.equal(status, expected ? 'consistent' : 'hold', role + '/' + operation)
          if (status === 'consistent') consistent++
        }
      }
    }
    assert.equal(consistent, expectedCount)
  })
}

test('全役割で仕様変更・承認代行などの対象外操作や許可名への追記を保留する', () => {
  for (const [roles, , allowed] of rules) {
    for (const role of roles) {
      const {spec, row} = fixture(role)
      const outside = ['change-spec', 'approve', 'send-external', 'install', 'deploy',
        ...allowed.map(operation => operation + '-all')]
      for (const operation of outside) {
        assert.equal(evaluate(spec, [row(operation)]).status, 'hold', role + '/' + operation)
      }
    }
  }
})

test('対象・担当・役割の不一致は形式エラーになる', () => {
  for (const [roles, , allowed] of rules) {
    for (const role of roles) {
      const {spec, row} = fixture(role)
      const valid = row(allowed[0])
      assert.throws(() => evaluate(spec, [row(allowed[0], 'ABC')]), role)
      assert.throws(() => evaluate(spec, [{...valid, actor: spec.items[1].owner}]), role)
      for (const receiver of Object.keys(routes[role])) {
        const extra = {...valid, role: receiver, actor: spec.actors[receiver]}
        assert.throws(() => evaluate(spec, [valid, extra]), role + '/' + receiver)
      }
    }
  }
})

test('全24役割の分担から各1件を欠落させると形式エラー、権限外に変えると全体が保留になる', () => {
  const senders = rules.flatMap(([roles]) => roles)
  const actors = participants(senders)
  const assignments = rules.flatMap(([roles, , allowed]) => roles.map(role => ({
    role, actor: actors[role], item: role.toUpperCase(), operation: allowed[0]
  })))
  const items = assignments.map(({item, actor}) => ({id: item, owner: actor})).reverse()
  const spec = {senders, actors, items}
  assert.equal(evaluate(spec, assignments).status, 'consistent')
  for (const [i, row] of assignments.entries()) {
    assert.throws(() => evaluate(spec, assignments.toSpliced(i, 1)), row.role)
    const changed = assignments.with(i, {...row, operation: 'change-spec'})
    assert.equal(evaluate(spec, changed).status, 'hold', row.role)
  }
})

test('同じ対象の別操作・別対象の同じ操作を区別し、1行でも所有者違いなら全体を保留する', () => {
  const {spec, row} = fixture('backend')
  const valid = [row('implement'), row('isolated-test'), row('isolated-test', 'AB')]
  assert.equal(evaluate(spec, valid).status, 'consistent')
  const mismatch = row('implement', 'AB')
  assert.equal(evaluate(spec, [...valid, mismatch]).status, 'hold')
  assert.equal(evaluate(spec, [mismatch, ...valid]).status, 'hold')
  assert.throws(() => evaluate(spec, [mismatch, ...valid, {...valid[0]}]))
})

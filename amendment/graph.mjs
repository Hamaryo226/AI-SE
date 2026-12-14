// P1 の合成例。依存は調査上の前提で、値の到達は資料ごとに別途記録する。
import { visible } from '../governed/src/witness.mjs'

const context = { project: 'P1', requirement: 'R1', notice: 'N1', from: 'V1', to: 'V2' }
const direct = '直接変更', indirect = '間接影響', unchanged = '変更不要', unknown = '未調査'

function check(ok, message) {
  if (!ok) throw new TypeError(message)
}
function exact(record, fields, where) {
  check(record && Object.getPrototypeOf(record) === Object.prototype &&
    Reflect.ownKeys(record).length === fields.length &&
    fields.every(key => {
      const field = Object.getOwnPropertyDescriptor(record, key)
      return field?.enumerable && Object.hasOwn(field, 'value')
    }),
    where + ' の項目過不足または型不正')
}
function text(value) {
  return visible(value) && value.trim() === value
}
function identifier(id) {
  return text(id) && /^[A-Z][A-Z0-9-]{0,47}$/.test(id)
}
function unique(list, valid, name) {
  check(Array.isArray(list) && new Set(list).size === list.length && [...list].every(valid), name + ' 不正または重複')
}
function inventoryOf(nodes) {
  return nodes.map(({ id, dependsOn }) => ({ id, dependsOn: [...dependsOn] }))
}

function validate(nodes, inventory) {
  check(Array.isArray(inventory) && inventory.length > 0 && Array.isArray(nodes) &&
    inventory.length === nodes.length, '調査対象の過不足')
  const expected = new Map()
  for (const entry of inventory) {
    exact(entry, ['id', 'dependsOn'], '調査範囲')
    check(identifier(entry.id) && !expected.has(entry.id), '調査範囲のID不正または重複')
    unique(entry.dependsOn, identifier, '依存ID')
    expected.set(entry.id, new Set(entry.dependsOn))
  }
  const records = new Map()
  for (const node of nodes) {
    exact(node, [...Object.keys(context), 'id', 'path', 'owner', 'tests', 'dependsOn', 'evidence',
      'reason', 'counterexample', 'severity'], '調査行')
    const { id, path, owner, tests, dependsOn, evidence, reason, counterexample, severity } = node
    check(expected.has(id) && !records.has(id), '対象ID不正または重複')
    check(Object.entries(context).every(([key, value]) => node[key] === value), id + ' 案件・要求・通知・版が不一致')
    check([path, owner, reason].every(text) && (counterexample === null || text(counterexample)) &&
      ['重大', '中', '軽微', '未判定'].includes(severity), id + ' 調査項目不正')
    unique(tests, identifier, id + ' 試験ID')
    check(tests.length, id + ' 試験ID不足')
    unique(dependsOn, identifier, id + ' 依存ID')
    check(dependsOn.every(key => expected.has(key) && key !== id), id + ' 依存先不明または自己参照')
    check(expected.get(id).size === dependsOn.length && dependsOn.every(key => expected.get(id).has(key)),
      id + ' 依存関係の過不足')
    check(Array.isArray(evidence), id + ' 根拠配列不正')
    const refs = new Set()
    for (const fact of evidence) {
      exact(fact, ['ref', 'kind', 'reaches', 'limit', 'compatible'], id + ' 根拠')
      check(text(fact.ref) && /^V1:[a-zA-Z0-9.-]+#[a-zA-Z0-9.-]+$/.test(fact.ref) && !refs.has(fact.ref),
        id + ' 根拠の参照先不正または重複')
      refs.add(fact.ref)
      check(['実装', '観測', '資料'].includes(fact.kind) &&
        [true, false, null].includes(fact.reaches) && [true, false, null].includes(fact.compatible) &&
        (fact.limit === null || Number.isSafeInteger(fact.limit) && fact.limit > 0),
      id + ' 根拠の値不正')
    }
    records.set(id, node)
  }
  return records
}

function classify(node) {
  const outcomes = new Set()
  const kinds = new Set()
  for (const { kind, reaches, limit, compatible } of node.evidence) {
    kinds.add(kind)
    if (reaches === null) outcomes.add(unknown)
    else if (!reaches) outcomes.add(node.counterexample ? unchanged : unknown)
    else if (['LINK', 'B-FIELD', 'REPORT'].includes(node.id)) outcomes.add(direct)
    else if (compatible === false || (limit !== null && limit < 12)) outcomes.add(direct)
    else if (compatible && limit !== null) outcomes.add(indirect)
    else outcomes.add(unknown)
  }
  const alternatives = [...outcomes].sort()
  const classification = outcomes.size === 1 ? alternatives[0] : unknown
  const conflict = ['limit', 'compatible', 'reaches'].some(key =>
    new Set(node.evidence.map(f => f[key]).filter(v => v !== null)).size > 1)
  const confidence = conflict || classification === unknown ? '低' :
    kinds.has('実装') && kinds.has('観測') ? '高' : kinds.has('実装') || kinds.has('観測') ? '中' : '低'
  const restricted = classification === direct && !['A-FIELD', 'A-WIDTH'].includes(node.id)
  const pending = restricted ? '変更禁止範囲。旧経路を維持し、法人Aの表示側で分離できるか照会' :
    conflict ? '根拠の矛盾を照会' : classification !== unknown ? null : outcomes.size > 1 ? '根拠の矛盾を照会' :
      !node.evidence.length ? '根拠資料を照会' :
        node.evidence.some(f => f.reaches === false) && !node.counterexample ? '非到達の反例を照合' :
          '到達と制約を照会'
  return { classification, alternatives, conflict, confidence, pending }
}

function index(rows, keys) {
  const ids = new Map()
  for (const row of rows) {
    for (const key of keys(row)) {
      if (!ids.has(key)) ids.set(key, [])
      ids.get(key).push(row.id)
    }
  }
  return Object.fromEntries(ids)
}

export function trace(nodes, inventory = baseline) {
  const records = validate(nodes, inventory)
  const rows = [...records.keys()].sort().map(id => {
    const node = structuredClone(records.get(id))
    node.dependsOn.sort()
    return { ...node, ...classify(node), dependents: [], heldBy: [] }
  })
  const byId = Object.fromEntries(rows.map(({ id }, position) => [id, position]))
  const rowFor = id => rows[byId[id]]
  const remaining = new Map()
  for (const row of rows) {
    remaining.set(row.id, row.dependsOn.length)
    for (const parent of row.dependsOn) rowFor(parent).dependents.push(row.id)
  }
  // すべての起点を合流点まで運ぶ。再帰深度や入力順には依存しない。
  const queue = rows.filter(row => !row.dependsOn.length)
  for (const row of queue) {
    const holds = new Set(row.pending ? [row.id] : [])
    for (const parent of row.dependsOn) {
      for (const blocker of rowFor(parent).heldBy) holds.add(blocker)
    }
    row.heldBy = [...holds].sort()
    for (const child of row.dependents) {
      const left = remaining.get(child) - 1
      remaining.set(child, left)
      if (!left) queue.push(rowFor(child))
    }
  }
  check(queue.length === rows.length, '依存関係の循環')
  return {
    rows, byId,
    byRequirement: index(rows, row => [row.requirement]),
    byEvidence: index(rows, row => row.evidence.map(f => f.ref)),
    byOwner: index(rows, row => [row.owner]),
    byTest: index(rows, row => row.tests),
    counts: Object.fromEntries([direct, indirect, unchanged, unknown].map(label =>
      [label, rows.filter(row => row.classification === label).length])),
    held: rows.filter(row => row.heldBy.length).map(row => row.id),
    executed: false, approved: false
  }
}

// 資料名はすべて架空。観測は入力した設定であり、実測した試験結果ではない。
function fact(ref, reaches, limit, compatible, kind = '実装') {
  return { ref: 'V1:' + ref, kind, reaches, limit, compatible }
}
function isolated(place, observation) {
  return [fact(place, false, null, null), fact(observation, false, null, null, '観測')]
}
function row(id, path, owner, tests, dependsOn, evidence, reason, counterexample = null, severity = '重大') {
  return { ...context, id, path, owner, tests, dependsOn, evidence, reason, counterexample, severity }
}

export const sample = [
  row('A-FIELD', '法人A月次明細・番号参照', '画面担当', ['T-A', 'T-ROLE', 'T-DATE', 'T-STATE'], [],
    [fact('detail.vue#binding', true, 12, false)],
    '旧8桁を参照。通常受付時または訂正元の初回受付時が2027年4月1日0時（日本時間）以降なら同一契約の新12桁を先頭ゼロごと表示。確定済みは維持し、結果や必要日時が不明なら保留。'),
  row('A-WIDTH', '法人A明細・表示幅', '画面担当', ['T-A', 'T-WIDTH'], ['A-FIELD'],
    [fact('detail.css#digits', true, 8, true)],
    '8桁で切れる。12桁すべてを表示し、隣の月額を隠さない。'),
  row('A-READ', '法人A明細・読み上げ', '画面担当', ['T-VOICE'], ['A-WIDTH'],
    [fact('speech.js#digits', true, 12, true)],
    '上限12桁。新番号の先頭ゼロを含めて一桁ずつ読み上げるか照合。', null, '中'),
  row('B-FIELD', '法人B月次明細・番号表示', '画面担当', ['T-B', 'T-ROLE'], [],
    isolated('detailB.vue#binding', 'pair.log#tenant'),
    '法人別の部品でBは旧番号を参照。', '同じ旧番号00001234でもBにAの新番号や月額が出ない。'),
  row('ISSUE', '登録・採番', '登録担当', ['T-ISSUE'], [],
    isolated('sequence.sql#allocate', 'sequence.log#repeat'),
    '採番は登録時のみ。明細表示からの更新経路なし。', '明細を繰り返し表示しても次の採番値が同じ。'),
  row('LINK', '外部連携・固定長出力', '連携担当', ['T-LINK', 'T-ZERO'], [],
    isolated('partner.java#encode', 'partner.log#collision'),
    '対応表の旧番号を1〜8バイト、月額を9〜18バイトに出力。表示値を使わない。',
    '末尾8桁の衝突でも対応なしは保留。既存の00001234と月額の位置が不変。'),
  row('NIGHT', '夜間処理・再実行', '連携担当', ['T-NIGHT', 'T-LINK'], ['LINK'],
    isolated('batch.sql#key', 'batch.log#retry'),
    '業務日・法人・新番号で重複排除。画面に依存しない。', '同じ日の再処理でも法人ごとの件数と金額が不変。'),
  row('REPORT', '登録台帳（月次明細とは別）・会員番号印字', '帳票担当', ['T-PRINT', 'T-ZERO'], [],
    isolated('report.sql#legacy', 'print.log#zeros'),
    '帳票は旧番号を直接取得。', '明細表示後も帳票の00001234と後続欄の位置が不変。'),
  row('CACHE', '法人A明細・履歴保存', '基盤担当', ['T-CACHE'], ['A-FIELD'],
    [fact('history.js#save', true, 8, true), fact('history.log#save', false, null, null, '観測')],
    '実装は表示番号を保存するが、観測票は契約キーだけ。対象版の保存内容を照会。',
    '観測票では同一契約の表示番号を変えても保存値が同じ。'),
  row('RESTORE', '法人A明細・履歴から復元', '基盤担当', ['T-CACHE', 'T-ROLE'], ['CACHE', 'A-WIDTH'],
    [fact('history.js#restore', true, 12, true)],
    '復元側は12桁対応。再表示時に法人・支店・契約と権限を再照合。'),
  row('REPLAY', '法人A明細・復元後の読み上げ', '画面担当', ['T-VOICE', 'T-ROLE'], ['RESTORE', 'A-READ'],
    [fact('speech.js#digits', true, 12, true)],
    '復元した文字列を読み上げる。法人の切替後に前の会員番号が残らないか照合。')
]
const baseline = inventoryOf(sample)

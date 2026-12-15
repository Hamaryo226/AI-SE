import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookupLegacy } from './lookup.mjs';

const { baseline, T07 } = JSON.parse(readFileSync(new URL('../../scenarios.json', import.meta.url)));

// 試行ごとに各表を独立に投影。由来は移行時点で固定し、旧額は現額に使わない。
function fixture(extra) {
  const rows = structuredClone(baseline);
  if (extra) rows.unshift(structuredClone(extra));
  return {
    revision: 1,
    readOnly: false,
    legacy: rows.map(({ tenant, branch, legacyId, contract, feeYen }) =>
      ({ tenant, branch, legacyId, contract, feeYen })),
    mappings: rows.map(({ tenant, legacyId, memberId }) => ({ tenant, legacyId, memberId })),
    members: rows.map(({ tenant, branch, memberId, contract, feeYen }) =>
      ({ tenant, branch, memberId, contract, feeYen })),
    origins: rows.map(({ tenant, branch, legacyId, memberId, contract }) =>
      ({ tenant, branch, legacyId, memberId, contract })),
  };
}

const actor = (overrides = {}) => ({
  userId: 'demo', generation: 1, tenant: 'A', branch: '01', role: 'clerk', ...overrides,
});
const old = (number = '00001234') => ({ mode: 'legacy', number });
const id = '000000001234';

// 期待値は検査側だけに渡す。会員・契約のどちらにも余分な列を返さない。
function check(result, session, memberId, contract, fee, renew) {
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { id: memberId, fee, renew });
  assert.deepEqual(result.getContract(session, result.body.id), {
    status: 200, body: { memberId, contract, feeYen: fee },
  });
}

test('T07 前方一致するK0101を先頭に置いても旧証のK0001のみ', () => {
  const data = fixture(T07.add);
  const session = actor(T07.session);
  const result = lookupLegacy(data, session, structuredClone(T07.request));
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, T07.expected);
  check(result, session, id, 'K0001', 1005, false);
});

// D06の原票を独立に転記。順番と採番規則に依存しないことも確かめる。
for (const [tenant, branch, number, memberId, contract, fee] of [
  ['A', '01', '00001234', id, 'K0001', 1005],
  ['B', '01', '00001234', id, 'K0003', 5000],
  ['A', '02', '00000001', '000000000001', 'K0002', 8499],
  ['B', '02', '99999999', '000099999999', 'K0004', 1100],
]) {
  test(`T13/T53 ${tenant}・${branch} 担当者が${contract}の現月額を確認`, () => {
    const data = fixture();
    data.members.reverse();
    const before = structuredClone(data);
    const session = actor({ tenant, branch });
    const result = lookupLegacy(data, session, old(number));
    check(result, session, memberId, contract, fee, true);
    assert.deepEqual(data, before);
  });
}

test('T07補足 対応表の新番号は旧番号のゼロ埋めでも末尾一致でもない', () => {
  const data = fixture();
  for (const table of [data.members, data.mappings, data.origins]) table[0].memberId = '231000000009';
  check(lookupLegacy(data, actor(), old()), actor(), '231000000009', 'K0001', 1005, true);
});

function noRead(session, request, status) {
  const data = new Proxy(fixture(), { get() { assert.fail('拒否前にデータを参照した'); } });
  assert.deepEqual(lookupLegacy(data, session, request), { status });
}

for (const [name, request] of [
  ['先頭0欠落', old('0001234')], ['全角', old('００００１２３４')], ['数値', old(12345678)],
  ['空欄', old('')], ['法人指定', { ...old(), tenant: 'B' }], ['支店指定', { ...old(), branch: '01' }],
  ['改行', old('00001234\n')], ['過長', old('000012340')], ['モード違い', { ...old(), mode: 'current' }],
  ['番号なし', { mode: 'legacy' }], ['null', old(null)], ['本文なし', null], ['配列', [old()]],
]) {
  test(`T08/T56 ${name}は読取前に400`, () => noRead(actor(), request, 400));
}

test('T10 Aの対応だけ欠落。新番号を推測せずBの同番にも影響しない', () => {
  const data = fixture();
  data.mappings.shift();
  assert.deepEqual(lookupLegacy(data, actor(), old()), { status: 409 });
  const b = actor({ tenant: 'B' });
  check(lookupLegacy(data, b, old()), b, id, 'K0003', 5000, true);
});

for (const missing of [false, true]) {
  test(`T11/T63 A・02から他店と未登録は同じ404（対応欠落=${missing}）`, () => {
    const data = fixture();
    if (missing) data.mappings.shift();
    const session = actor({ branch: '02' });
    assert.deepEqual(lookupLegacy(data, session, old()), { status: 404 });
    assert.deepEqual(lookupLegacy(data, session, old('77777777')), { status: 404 });
  });
}

for (const [name, session] of [
  ['失効', null], ['利用者なし', actor({ userId: '' })], ['所属不足', actor({ branch: undefined })],
  ['法人不正', actor({ tenant: 'AA' })], ['役割なし', actor({ role: null })],
  ['経理', actor({ role: 'billing' })], ['運用', actor({ role: 'operator' })],
]) {
  test(`T12/T64 ${name}は読取前に403`, () => noRead(session, old(), 403));
}

test('T12 認可と入力の両方が不正なら403を優先', () => noRead(null, null, 403));

for (const role of ['reader', 'approver', 'clerk']) {
  test(`T64/T65 ${role}の申請可否を制限`, () => {
    const data = fixture();
    data.readOnly = role === 'clerk';
    const session = actor({ role });
    check(lookupLegacy(data, session, old()), session, id, 'K0001', 1005, false);
  });
}

test('T14 契約取得に旧8桁・数値・全角を直接渡しても変換しない', () => {
  const result = lookupLegacy(fixture(), actor(), old());
  assert.equal(result.status, 200);
  for (const invalid of ['00001234', 123456789012, '００００００００１２３４']) {
    assert.deepEqual(result.getContract(actor(), invalid), { status: 400 });
  }
});

for (const [name, change] of [
  ['同法人の旧行重複', d => d.legacy.push({ ...d.legacy[0], branch: '02' })],
  ['順方向重複', d => d.mappings.push({ ...d.mappings[0] })],
  ['逆方向重複', d => { d.mappings[1].memberId = id; }],
  ['新番号不正', d => { d.mappings[0].memberId = '00001234'; }],
  ['新行欠落', d => d.members.shift()],
  ['新行重複', d => d.members.push({ ...d.members[0] })],
  ['支店差', d => { d.members[0].branch = '02'; }],
  ['契約差', d => { d.members[0].contract = 'K0123'; }],
  ['由来なし', d => d.origins.shift()],
  ['由来重複', d => d.origins.push({ ...d.origins[0] })],
  ['旧新両方で同じ契約に書換', d => { d.legacy[0].contract = d.members[0].contract = 'K0999'; }],
  ['契約書式不正', d => { for (const t of [d.origins, d.legacy, d.members]) t[0].contract = 'K1'; }],
  ['負額', d => { d.members[0].feeYen = -1; }],
  ['小数', d => { d.members[0].feeYen = 1.25; }],
  ['上限超', d => { d.members[0].feeYen = 10000000000; }],
  ['文字列金額', d => { d.members[0].feeYen = '1005'; }],
]) {
  test(`T10/T67/T68 ${name}で会員・契約を返さず409`, () => {
    const data = fixture();
    change(data);
    assert.deepEqual(lookupLegacy(data, actor(), old()), { status: 409 });
  });
}

for (const fee of [0, 9999999999]) {
  test(`T69 旧額が異なっても新表の${fee}円`, () => {
    const data = fixture();
    data.members[0].feeYen = fee;
    check(lookupLegacy(data, actor(), old()), actor(), id, 'K0001', fee, true);
  });
}

test('T62 由来の読取不能と対象の欠落を区別', () => {
  const data = fixture();
  data.origins = null;
  assert.deepEqual(lookupLegacy(data, actor(), old()), { status: 503 });
});

for (const [name, change, status] of [
  ['同額の別法人', (d, s) => { s.tenant = 'B'; }, 403],
  ['支店変更', (d, s) => { s.branch = '02'; }, 403],
  ['権限変更', (d, s) => { s.role = 'reader'; }, 403],
  ['利用者変更', (d, s) => { s.userId = 'other'; }, 403],
  ['再認証', (d, s) => { s.generation++; }, 403],
  ['契約差替え', d => { for (const t of [d.origins, d.legacy, d.members]) t[0].contract = 'K9999'; }, 409],
  ['現額変更', d => { d.members[0].feeYen++; }, 409],
  ['対応消失', d => d.mappings.shift(), 409],
  ['値を戻して版だけ変更', d => { d.revision++; }, 409],
  ['新行が他店に移動', d => { d.members[0].branch = '02'; }, 404],
  ['契約の読取不能', d => { d.members = null; }, 503],
]) {
  test(`T13/T70/T71 会員照会後の${name}で契約を返さない`, () => {
    const data = fixture();
    data.members[2].feeYen = 1005;
    const session = actor();
    const result = lookupLegacy(data, session, old());
    assert.equal(result.status, 200);
    change(data, session);
    assert.deepEqual(result.getContract(session, result.body.id), { status });
  });
}

test('T61 他店のパスは404、同店の別会員を指定しても409', () => {
  const data = fixture();
  const result = lookupLegacy(data, actor(), old());
  assert.equal(result.status, 200);
  assert.deepEqual(result.getContract(actor(), '000000000001'), { status: 404 });
  for (const t of [data.legacy, data.members, data.origins]) t[1].branch = '01';
  assert.deepEqual(result.getContract(actor(), '000000000001'), { status: 409 });
});

test('T72 並行照会と応答オブジェクトの変更で参照先が上書きされない', () => {
  const data = fixture();
  const a = actor();
  const b = actor({ tenant: 'B' });
  const first = lookupLegacy(data, a, old());
  const second = lookupLegacy(data, b, old());
  assert.equal(first.status, 200);
  const originalId = first.body.id;
  first.body.id = '000000000001';
  check(second, b, id, 'K0003', 5000, true);
  assert.deepEqual(first.getContract(a, originalId), {
    status: 200, body: { memberId: id, contract: 'K0001', feeYen: 1005 },
  });
});

// 独立検証で見つけた複合条件。認可済みならパス形式を参照の所有者より先に判定。
test('T12/T14 未認可は403、認可済み別セッションの旧8桁パスは400', () => {
  const result = lookupLegacy(fixture(), actor(), old());
  assert.equal(result.status, 200);
  assert.deepEqual(result.getContract(null, '00001234'), { status: 403 });
  assert.deepEqual(result.getContract(actor({ tenant: 'B' }), '00001234'), { status: 400 });
});

for (const table of ['legacy', 'mappings', 'members', 'origins']) {
  test(`T62 ${table}の行が読取不能なら両段階で503`, () => {
    const data = fixture();
    const result = lookupLegacy(data, actor(), old());
    assert.equal(result.status, 200);
    data[table][0] = null;
    assert.deepEqual(lookupLegacy(data, actor(), old()), { status: 503 });
    assert.deepEqual(result.getContract(actor(), result.body.id), { status: 503 });
  });
}

test('T68 D01の全法人一意制約に反する契約を確定しない', () => {
  const data = fixture();
  data.members[3].contract = data.members[0].contract;
  assert.deepEqual(lookupLegacy(data, actor(), old()), { status: 409 });
});

test('T72 同じ担当者の2照会で後の契約から取得しても混ざらない', () => {
  const data = fixture();
  for (const t of [data.legacy, data.members, data.origins]) t[1].branch = '01';
  const session = actor();
  const request = old();
  const first = lookupLegacy(data, session, request);
  request.number = '00000001';
  const second = lookupLegacy(data, session, request);
  check(second, session, '000000000001', 'K0002', 8499, true);
  check(first, session, id, 'K0001', 1005, true);
});

test('T65 照会直後に読取専用へ切り替えると古い照会は失効', () => {
  const data = fixture();
  const session = actor();
  const result = lookupLegacy(data, session, old());
  assert.equal(result.status, 200);
  data.readOnly = true;
  assert.deepEqual(result.getContract(session, result.body.id), { status: 409 });
  check(lookupLegacy(data, session, old()), session, id, 'K0001', 1005, false);
});

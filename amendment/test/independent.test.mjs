import assert from 'node:assert/strict';
import test from 'node:test';
import { plan } from '../plan.mjs';

const before = '2028-02-29T14:59:59.999Z';
const boundary = '2028-03-01T00:00:00+09:00';
const after = '2028-02-29T15:00:00.001Z';
const legacy = ['00260741', '01402869', '06215970', '09875301'];
const current = ['000512309876', '000819321058', '000953178245', '000164725813'];

function row(id, overrides = {}) {
  return {
    id, tenant: 'A', route: 'statement', state: 'pending',
    acceptedAt: before, issuedAt: after, originalAt: null,
    ...overrides,
  };
}

function input(rows, rules = {}) {
  return {
    project: 'PR-74', request: 'RQ-31', original: 'V9',
    notice: {
      id: 'NT-52', project: 'PR-74', request: 'RQ-31', from: 'V9', to: 'V10',
      tenant: 'A', effectiveAt: boundary, basis: 'acceptedAt',
      correction: 'original', finalized: 'preserve', ...rules,
    },
    rows: rows.map((fields, index) => ({
      legacy: legacy[index], current: current[index], ...fields,
    })),
  };
}

function check(batch, expected) {
  const actual = plan(batch).rows.map(({ id, decision, display }) => [id, decision, display]);
  assert.deepEqual(actual, expected);
}

test('受付基準では境界の1ミリ秒前まで旧番号、同一瞬間から新番号を入力順に返す', () => {
  check(input([
    row('Z7', { acceptedAt: after, issuedAt: before }),
    row('A1'),
    row('N3', { acceptedAt: '2028-02-29T10:00:00.000-05:00', legacy: null }),
    row('B4', { acceptedAt: '2028-02-29T15:00:00Z', issuedAt: null }),
  ]), [
    ['Z7', 'new', current[0]],
    ['A1', 'old', legacy[1]],
    ['N3', 'new', current[2]],
    ['B4', 'new', current[3]],
  ]);
});

test('発行基準では受付時刻に依存せず、発行時刻がなければ保留する', () => {
  check(input([
    row('I1', { acceptedAt: null }),
    row('I2', { acceptedAt: after, issuedAt: before }),
    row('I3', { issuedAt: null }),
  ], { basis: 'issuedAt' }), [
    ['I1', 'new', current[0]],
    ['I2', 'old', legacy[1]],
    ['I3', 'hold', null],
  ]);
});

test('原取引基準の訂正は通常の基準が未定でも原取引時刻だけで判定する', () => {
  check(input([
    row('C1', { state: 'correction', originalAt: before, acceptedAt: after }),
    row('C2', { state: 'correction', originalAt: boundary }),
    row('C3', { state: 'correction', originalAt: null }),
    row('P1'),
  ], { basis: null }), [
    ['C1', 'old', legacy[0]],
    ['C2', 'new', current[1]],
    ['C3', 'hold', null],
    ['P1', 'hold', null],
  ]);
});

test('訂正時基準では通常と同じ発行基準を使い、原取引時刻で補完しない', () => {
  check(input([
    row('D1', { state: 'correction', originalAt: before }),
    row('D2', { state: 'correction', issuedAt: before, originalAt: after }),
    row('D3', { state: 'correction', issuedAt: null, originalAt: before }),
  ], { correction: 'current', basis: 'issuedAt' }), [
    ['D1', 'new', current[0]],
    ['D2', 'old', legacy[1]],
    ['D3', 'hold', null],
  ]);
});

test('訂正規則と確定規則の未決定は通常明細の判定に影響しない', () => {
  check(input([
    row('R1', { state: 'correction', originalAt: after }),
    row('R2', { state: 'final' }),
    row('R3', { acceptedAt: after }),
    row('R4', { acceptedAt: null }),
  ], { correction: null, finalized: null }), [
    ['R1', 'hold', null],
    ['R2', 'hold', null],
    ['R3', 'new', current[2]],
    ['R4', 'hold', null],
  ]);
});

test('適用日時と規則が未定でも他社明細と出力経路は各行の旧番号を使う', () => {
  check(input([
    row('M1', { acceptedAt: after }),
    row('M2', { tenant: 'B', acceptedAt: null, issuedAt: null }),
    row('M3', { route: 'export', state: 'correction', legacy: '81360000' }),
    row('M4', { tenant: 'B', route: 'export', legacy: null }),
  ], { effectiveAt: null, basis: null, correction: null, finalized: null }), [
    ['M1', 'hold', null],
    ['M2', 'old', legacy[1]],
    ['M3', 'old', '81360000'],
    ['M4', 'hold', null],
  ]);
});

test('適用日時だけが未定なら比較が必要な明細だけを保留する', () => {
  check(input([
    row('T1'),
    row('T2', { state: 'correction', originalAt: after }),
    row('T3', { state: 'final' }),
    row('T4', { route: 'export', acceptedAt: after }),
  ], { effectiveAt: null }), [
    ['T1', 'hold', null],
    ['T2', 'hold', null],
    ['T3', 'keep', null],
    ['T4', 'old', legacy[3]],
  ]);
});

test('旧番号がない境界前の明細は新番号の切り出しで代用しない', () => {
  check(input([row('L1', { legacy: null })]), [['L1', 'hold', null]]);
});

test('結果不明は対象や経路によらず保留し、確定済みの保持時は表示候補を出さない', () => {
  check(input([
    row('U1', { state: 'unknown', acceptedAt: after }),
    row('U2', { state: 'unknown', tenant: 'B' }),
    row('U3', { state: 'unknown', route: 'export' }),
    row('F1', { state: 'final', legacy: null, acceptedAt: null }),
  ]), [
    ['U1', 'hold', null],
    ['U2', 'hold', null],
    ['U3', 'hold', null],
    ['F1', 'keep', null],
  ]);
});

test('確定済みの再確認は対象明細だけを保留する', () => {
  check(input([
    row('F2', { state: 'final' }),
    row('F3', { state: 'final', tenant: 'B' }),
    row('F4', { state: 'final', route: 'export' }),
  ], { finalized: 'review' }), [
    ['F2', 'hold', null],
    ['F3', 'keep', null],
    ['F4', 'keep', null],
  ]);
});

for (const [field, value] of [['project', 'PR-75'], ['request', 'RQ-32'], ['from', 'V8']]) {
  test(`通知の ${field} が一致しない入力は拒否する`, () => {
    assert.throws(() => plan(input([row('X1')], { [field]: value })));
  });
}

for (const [field, value] of [
  ['id', '1BAD'],
  ['legacy', '1234567'],
  ['current', '00051230987X'],
  ['acceptedAt', '2027-02-29T15:00:00Z'],
  ['acceptedAt', '2028-02-29T15:00:00'],
  ['acceptedAt', '2028-02-29T15:00:00+09:60'],
]) {
  test(`形式不正の ${field} = ${value} は保留にせず入力を拒否する`, () => {
    assert.throws(() => plan(input([row('X2', { [field]: value })])));
  });
}

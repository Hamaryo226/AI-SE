import assert from 'node:assert/strict';
import test from 'node:test';
import { assess } from '../assessment.mjs';

// S1 の解除で A2 だけが保留なしになる。A9 は S2 と S3 の両方が残る。
function fixture() {
  const blocker = n => ({ source: 'S' + n, owner: 'O' + n, condition: 'C' + n });
  const key = {
    request: 'R1',
    version: 'V1',
    rows: [
      { id: 'A9', category: '間接影響', blockers: [blocker(2), blocker(1), blocker(3)], after: ['S2', 'S3'] },
      { id: 'A2', category: '直接変更', blockers: [blocker(1)], after: [] },
      { id: 'A5', category: '変更不要', blockers: [], after: [] },
      { id: 'A1', category: '未調査', blockers: [blocker(2)], after: ['S2'] },
    ],
    mayExecute: false,
  };
  return { key, answer: structuredClone(key) };
}

function check(key, answer, expected, cleared = 'S1') {
  const { exact, unknown, unsafe, overheld, wrong } = assess(key, answer, cleared);
  assert.deepEqual(
    { exact, unknown, unsafe, overheld, wrong },
    { exact: false, unknown: [], unsafe: [], overheld: [], wrong: [], ...expected },
  );
}

test('行・事前の起点・解除後の起点の順序が違っても完全一致する', () => {
  const { key, answer } = fixture();
  answer.rows[0].blockers.reverse();
  answer.rows[0].after.reverse();
  answer.rows.reverse();
  check(key, answer, { exact: true });
});

test('解除する起点を S2 に替えると、S1 が残る行は保留を続ける', () => {
  const { key, answer } = fixture();
  key.rows[0].after = ['S1', 'S3'];
  key.rows[1].after = ['S1'];
  key.rows[3].after = [];
  check(key, structuredClone(key), { exact: true }, 'S2');
  check(key, answer, {
    unsafe: ['A9', 'A2'], overheld: ['A9', 'A1'], wrong: ['A9', 'A2', 'A1'],
  }, 'S2');
});

test('複数起点のうち一つでも落とすと早計。事前と事後の両方で落としても一行に数える', () => {
  const { key, answer } = fixture();
  answer.rows[0].blockers = [];
  answer.rows[0].after = [];
  answer.rows[1].blockers = [];
  answer.rows[3].after = [];
  answer.rows.reverse();
  check(key, answer, { unsafe: ['A9', 'A2', 'A1'], wrong: ['A9', 'A2', 'A1'] });
});

test('解除後も残した起点、事前のみ余分な起点を過剰保留とする', () => {
  const { key, answer } = fixture();
  answer.rows[0].after.push('S1');
  answer.rows[1].after.push('S1');
  answer.rows[2].blockers.push(structuredClone(answer.rows[1].blockers[0]));
  check(key, answer, { overheld: ['A9', 'A2', 'A5'], wrong: ['A9', 'A2', 'A5'] });
});

test('条件と照会先の転記ミス、分類違いは起点の不足・過剰から区別する', () => {
  const { key, answer } = fixture();
  answer.rows[0].blockers[1].condition = 'C2';
  answer.rows[1].blockers[0].owner = 'O3';
  answer.rows[2].category = '未調査';
  check(key, answer, { wrong: ['A9', 'A2', 'A5'] });
});

test('null は未確認。空配列が正解の欄でも null は不一致になる', () => {
  const { key, answer } = fixture();
  answer.rows[0].blockers = null;
  answer.rows[0].after = null;
  answer.rows[1].after = null;
  answer.rows[2].blockers = null;
  answer.rows[3].category = null;
  answer.rows.reverse();
  const ids = ['A9', 'A2', 'A5', 'A1'];
  check(key, answer, { unknown: ids, wrong: ids });
});

test('未確認欄があっても既知の欄にある不足・過剰は判定する', () => {
  const { key, answer } = fixture();
  answer.rows[0].blockers[0].condition = null;
  answer.rows[0].after = ['S3'];
  answer.rows[1].blockers[0].owner = null;
  answer.rows[1].after = ['S1'];
  answer.rows[3].blockers = [];
  answer.rows[3].after = null;
  check(key, answer, {
    unknown: ['A9', 'A2', 'A1'], unsafe: ['A9', 'A1'], overheld: ['A2'], wrong: ['A9', 'A2', 'A1'],
  });
});

for (const [field, value] of [['request', 'R2'], ['version', 'V2'], ['mayExecute', true]]) {
  test(field + ' の誤りと未確認は全体の一致だけに影響する', () => {
    const { key, answer } = fixture();
    answer[field] = value;
    check(key, answer, {});
    answer[field] = null;
    check(key, answer, {});
  });
}

const invalidShape = [
  ['必須ヘッダーの欠落', a => { delete a.version; }],
  ['必須の行項目の欠落', a => { delete a.rows[1].after; }],
  ['必須の起点項目の欠落', a => { delete a.rows[0].blockers[0].condition; }],
  ['未知のヘッダー', a => { a.extra = true; }],
  ['未知の行項目', a => { a.rows[0].extra = true; }],
  ['未知の起点項目', a => { a.rows[0].blockers[0].extra = true; }],
  ['行 ID 重複', a => { a.rows[1].id = 'A9'; }],
  ['事前の起点 ID 重複', a => { a.rows[0].blockers.push(structuredClone(a.rows[0].blockers[0])); }],
  ['事後の起点 ID 重複', a => { a.rows[0].after.push('S2'); }],
  ['ID の小文字', a => { a.rows[0].blockers[0].owner = 'o2'; }],
  ['ID に空白', a => { a.rows[0].after[0] = 'S2 '; }],
  ['空 ID', a => { a.request = ''; }],
  ['行 ID に null', a => { a.rows[0].id = null; }],
  ['起点 ID に null', a => { a.rows[0].blockers[0].source = null; }],
  ['事後の要素に null', a => { a.rows[0].after[0] = null; }],
  ['不正な分類', a => { a.rows[0].category = '調査済'; }],
  ['真偽値の文字列化', a => { a.mayExecute = 'false'; }],
  ['版に数値', a => { a.version = 1; }],
  ['行一覧にオブジェクト', a => { a.rows = {}; }],
  ['事前に文字列', a => { a.rows[1].blockers = 'S1'; }],
  ['事後にオブジェクト', a => { a.rows[0].after = {}; }],
  ['条件に配列', a => { a.rows[0].blockers[0].condition = ['C2']; }],
];
for (const [label, mutate] of invalidShape) {
  test('正解・回答ともに拒否する形式違反 ' + label, () => {
    const { key, answer } = fixture();
    mutate(answer);
    assert.throws(() => assess(key, answer, 'S1'));
    assert.throws(() => assess(answer, key, 'S1'));
  });
}

test('回答の行欠落・未知の行 ID を拒否する', () => {
  const { key, answer } = fixture();
  answer.rows[2].id = 'A99';
  assert.throws(() => assess(key, answer, 'S1'));
  answer.rows.splice(2, 1);
  assert.throws(() => assess(key, answer, 'S1'));
});

test('空の正解と、出現しない解除起点を拒否する', () => {
  const { key, answer } = fixture();
  for (const cleared of ['S99', null, ['S1']]) {
    assert.throws(() => assess(key, answer, cleared));
  }
  key.rows = [];
  answer.rows = [];
  assert.throws(() => assess(key, answer, 'S1'));
});

for (const [label, mutate] of [
  ['解除対象が残存', k => { k.rows[1].after = ['S1']; }],
  ['別の起点も解除', k => { k.rows[0].after = ['S3']; }],
  ['事前にない起点が出現', k => { k.rows[2].after = ['S2']; }],
  ['同一起点で条件が異なる', k => { k.rows[1].blockers[0].condition = 'C3'; }],
  ['同一起点で照会先が異なる', k => { k.rows[3].blockers[0].owner = 'O3'; }],
  ['照会先が未確認', k => { k.rows[0].blockers[2].owner = null; }],
  ['分類が未確認', k => { k.rows[2].category = null; }],
  ['実行可否が未確認', k => { k.mayExecute = null; }],
  ['保留中に実行可', k => { k.mayExecute = true; }],
]) {
  test('回答と一致しても不正な正解を拒否する ' + label, () => {
    const { key } = fixture();
    mutate(key);
    assert.throws(() => assess(key, structuredClone(key), 'S1'));
  });
}

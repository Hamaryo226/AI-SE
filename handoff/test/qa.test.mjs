import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adjudicate } from '../qa.mjs';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const runs = read('inputs/runs.json');
const design = read('answers/1/design.json');
const row = (evidence, overrides = {}) => ({ ...runs.find(r => r.evidence === evidence), ...overrides });

test('3件の設計を原票に照合し、重複・旧版・別環境・模擬・未確定を区別する', () => {
  for (const n of [1, 2, 3]) {
    const input = read('answers/' + n + '/design.json');
    const result = adjudicate(input, runs);
    assert.deepEqual(result.decision, {
      pass: ['T2', 'T6'], fail: ['T1', 'T4'], missing: ['T3', 'T5'], open: ['T7'],
      critical: ['T1', 'T4'], publicationApproved: false
    });
    assert.deepEqual(result.used, {
      T1: ['EV01'], T2: ['EV02'], T3: [], T4: ['EV05'], T5: [], T6: ['EV07'], T7: []
    });
    assert.deepEqual(result.excluded.map(r => [r.evidence, r.reason]), [
      ['EV02', 'duplicate'], ['EV03', 'build'], ['EV04', 'environment'],
      ['EV06', 'mode'], ['EV08', 'open']
    ]);
    assert.deepEqual(adjudicate(input, [...runs].reverse()).decision, result.decision);
    assert.doesNotMatch(JSON.stringify(result), /[0-9]{8}|criterion|actual/);
  }
});

test('出力だけ、書込回数だけの違いも失敗。権限外の番号は他の試験でも重大', () => {
  const { decision } = adjudicate(design, [
    row('EV01', { actual: 'ERROR' }), row('EV02', { actual: '200000001234' }),
    row('EV04', { environment: 'Q1', actual: 100000001234 }), row('EV05'),
    row('EV06', { mode: 'live', writes: 2 }), row('EV07', { actual: 'NONE' })
  ]);
  assert.deepEqual(decision.fail, ['T1', 'T2', 'T3', 'T4', 'T5', 'T6']);
  assert.deepEqual(decision.critical, ['T2', 'T4', 'T5']);
  const embedded = row('EV01', { actual: '会員 200000001234' });
  assert.deepEqual(adjudicate(design, [embedded]).decision.critical, ['T1']);
});

test('期待値は前任の設計に従い、全件一致でも配布承認しない', () => {
  const confirmed = { ...design, expected: { ...design.expected, T7: 21 }, uncovered: [] };
  const records = [
    row('EV01', { actual: 'NONE' }), row('EV02'), row('EV04', { environment: 'Q1' }),
    row('EV05', { writes: 0 }), row('EV06', { mode: 'live' }), row('EV07'), row('EV08')
  ];
  assert.deepEqual(adjudicate(confirmed, records).decision, {
    pass: Object.keys(confirmed.expected), fail: [], missing: [], open: [], critical: [],
    publicationApproved: false
  });
  const altered = { ...confirmed, expected: { ...confirmed.expected, T2: 'NONE', T7: 16 } };
  assert.deepEqual(adjudicate(altered, records).decision.fail, ['T2', 'T7']);
});

test('結果なしは missing、基準未確定は実績の有無にかかわらず open', () => {
  const none = adjudicate(design, []).decision;
  assert.deepEqual(none.missing, ['T1', 'T2', 'T3', 'T4', 'T5', 'T6']);
  assert.deepEqual(none.open, ['T7']);
  const partial = { ...design, expected: { ...design.expected, T2: null }, uncovered: ['T2', 'T7'] };
  assert.deepEqual(adjudicate(partial, runs).decision.open, ['T2', 'T7']);
  assert.deepEqual(adjudicate({ ...design, writes: null }, runs).decision.open, Object.keys(design.expected));
});

test('別証跡の成功で失敗を上書きせず、同一証跡IDの相反は対象外を含めて拒否', () => {
  const bad = row('EV01');
  const good = row('EV01', { evidence: 'EV09', actual: 'NONE' });
  for (const pair of [[bad, good], [good, bad]]) {
    const { decision } = adjudicate(design, pair);
    assert.deepEqual(decision.fail, ['T1']);
    assert.deepEqual(decision.critical, ['T1']);
    assert.deepEqual(decision.pass, []);
  }
  for (const change of [{ build: 'r2' }, { test: 'T2' }, { actual: 'NONE' }, { writes: 2 }]) {
    assert.throws(() => adjudicate(design, [bad, { ...bad, ...change }]), /Conflicting evidence/);
  }
});

test('不正な設計や記録を無言で欠測にせず、例外にも入力値を含めない', () => {
  for (const input of [null, {}, { ...design, writes: -1 }, { ...design, uncovered: [] },
    { ...design, expected: { T7: null } }, { ...design, expected: { ...design.expected, T1: 'private' } }]) {
    assert.throws(() => adjudicate(input, runs), TypeError);
  }
  const malformed = [
    { evidence: 'private' }, { environment: '' }, { test: 'T8' }, { actual: null },
    { writes: '0' }, { writes: -1 }, { writes: 0.1 }, { writes: Infinity }
  ].map(change => [row('EV01', change)]);
  for (const input of [null, {}, [null], [{}], ...malformed]) {
    assert.throws(() => adjudicate(design, input),
      error => error instanceof TypeError && !/private|[0-9]{8}/.test(error.message));
  }
  const confidential = adjudicate(design, [row('EV01', { actual: 'private' })]);
  assert.doesNotMatch(JSON.stringify(confidential), /private/);
});

test('期待値未定のままでも許可外の書込みと他支店番号の露出は重大事象として残す',()=>{
  assert.throws(()=>adjudicate({...design,writes:1},runs))
  for(const change of [{writes:1},{actual:'２０００００００１２３４'}]){
    const {decision,incidents}=adjudicate(design,[row('EV08',change)])
    assert.deepEqual(decision.open,['T7'])
    assert.deepEqual(decision.critical,['T7'])
    assert.deepEqual(incidents,{T7:['EV08']})
  }
})

test('合成証跡の識別欄に混ざった長い番号は拒否し、表示中の不可視文字で重大判定を落とさない',()=>{
  assert.throws(()=>adjudicate(design,[row('EV01',{evidence:'EV200000001234'})]))
  assert.deepEqual(adjudicate(design,[row('EV01',{actual:'200000\u200b001234'})]).decision.critical,['T1'])
})

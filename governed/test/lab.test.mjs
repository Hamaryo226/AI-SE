import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixture, key, validateRow, nextId, legacyRecord, partnerRecord, legacyScreen, screen,
  NumberMap, migrate, rollback, reconcile, issue, settle, cancel, Renewals, ImportLedger, nightly } from '../lab/model.mjs';
import { repeat } from '../lab/run.mjs';

const source = fixture();
const data = migrate(source);
const numbers = new NumberMap(data.register);
const first = data.rows[0];
const clerk = {id:'01', tenant:'A', branch:'01', role:'clerk'};
const boss = {...clerk, role:'approver', id:'02'};

test('LAB-01 固定長はASCII。先頭0、18バイト、法人単位の識別を維持', () => {
  assert.equal(source[0].memberId, source[2].memberId);
  assert.notEqual(key(source[0]), key(source[2]));
  for (const row of source) {
    const line = legacyRecord(row);
    assert.equal(Buffer.byteLength(line), 18);
    assert.equal(line.slice(0, 8), row.memberId);
  }
  for (const memberId of [12345678, '１２３４５６７８','0000000 ','1234567\n','123456789']) {
    assert.throws(() => validateRow({...source[0], memberId}, 8), /BAD_ID/);
  }
  for (const feeYen of [-1, Infinity, 0.1, 10_000_000_000, '1']) {
    assert.throws(() => legacyRecord({...source[0], feeYen}), /BAD_AMOUNT/);
  }
  assert.equal(legacyRecord({...source[0], feeYen:0}), '000012340000000000');
});

test('LAB-02-A 末尾一致を誤送信しない。登録済み別番号・法人境界と対応表の一意制約', () => {
  const newMember = {...first, memberId:'199900001234', legacyId:'00001234'};
  assert.equal(partnerRecord(newMember, numbers).state, 'HOLD');
  const alternate = {tenant:'A', legacyId:'98765432', memberId:newMember.memberId};
  const registry = new NumberMap([alternate]);
  assert.equal(partnerRecord(newMember, registry).record, '987654320000001005');
  assert.equal(partnerRecord({...newMember, tenant:'B'}, registry).state, 'HOLD');
  for (const changed of [{legacyId:'12345678'}, {memberId:first.memberId}]) {
    assert.throws(() => new NumberMap([alternate, {...alternate, ...changed}]), /DUPLICATE_MAPPING/);
  }
  assert.throws(() => new NumberMap([{...alternate, legacyId:'0000'}]), /BAD_MAPPING/);
  assert.equal(nextId('000000000009'), '000000000010');
  assert.equal(nextId('000099999999'), '000100000000');
  assert.throws(() => nextId('999999999999'), /EXHAUSTED/);
});

test('LAB-02-B 改修の対象外の夜間処理は順番・金額・契約を維持', () => {
  const reversed = data.rows.slice().reverse();
  const output = nightly(data.rows, reversed);
  assert.deepEqual(output, nightly(data.rows, reversed, false));
  assert.equal(output[0], 'B,000099999999,K0004,1100');
  assert.throws(() => nightly(data.rows, [{...first, tenant:'B'}]), /UNMATCHED_CONTRACT/);
});

test('LAB-03 差戻し後だけ再申請でき、監査履歴は変更できない', () => {
  const ledger = new Renewals();
  const submit = () => ledger.request(clerk, first, '2027-01');
  assert.throws(() => ledger.request(boss, first, '2027-01'), /FORBIDDEN/);
  const ref = submit();
  assert.throws(submit, /DUPLICATE_REQUEST/);
  for (const actor of [clerk, {...boss, tenant:'B'}, {...boss, id:clerk.id}, {...boss, branch:'02'}]) {
    assert.throws(() => ledger.decide(actor, ref, 'RETURNED'), /FORBIDDEN/);
  }
  ledger.decide(boss, ref, 'RETURNED');
  assert.throws(() => ledger.decide(boss, ref, 'ACCEPTED'), /BAD_TRANSITION/);
  ledger.decide(boss, submit(), 'ACCEPTED');
  assert.throws(submit, /DUPLICATE_REQUEST/);
  const audit = ledger.history;
  audit[0].actor = 'other';
  assert.equal(ledger.history[0].actor, clerk.id);
  assert.equal(ledger.history.length, 4);
});

test('LAB-04 請求の旧版保持、端数、締日、取消、消込の境界', () => {
  assert.throws(() => issue(first, '2027-13', 1), /BAD_PERIOD/);
  for (const day of [0, 26, 1.5, '1']) assert.throws(() => issue(first, '2027-01', day), /AFTER_CUTOFF/);
  const old = issue(first, '2026-12', 25, 1);
  const bill = issue(first, '2027-01', 1);
  assert.equal(old.total, 1005);
  assert.equal(bill.total, 905);
  assert.throws(() => { old.total = 0; }, TypeError);
  for (const yen of [0, -1, 10.5, 906]) assert.throws(() => settle(bill, yen), /PAYMENT_REJECTED/);
  const partial = settle(bill, 904);
  assert.equal(partial.due, 1);
  assert.throws(() => cancel(partial), /PAID_OR_PARTIAL/);
  const paid = settle(partial, 1);
  assert.equal(paid.due, 0);
  for (const closed of [paid, cancel(bill)]) assert.throws(() => settle(closed, 1), /PAYMENT_REJECTED/);
});

test('LAB-05 未登録・不正長・再送衝突を拒否し、別法人の同一メッセージ番号を許容', () => {
  const ledger = new ImportLedger(numbers);
  const send = line => ledger.receive('A', 'r1', line);
  for (const line of ['123', '0'.repeat(19), '0'.repeat(17)+'\n', '１'.repeat(18)]) {
    assert.throws(() => send(line), /BAD_FIXED_WIDTH/);
  }
  assert.throws(() => send('0'.repeat(18)), /ID_MAP_REQUIRED/);
  assert.equal(send(legacyRecord(source[0])).state, 'RECEIVED');
  assert.equal(send(legacyRecord(source[0])).state, 'REPLAY');
  assert.throws(() => send(legacyRecord(source[1])), /CONFLICTING_REPLAY/);
  assert.equal(ledger.receive('B', 'r1', legacyRecord(source[2])).state, 'RECEIVED');
});

test('LAB-06-A すべての中断境界で再開・再実行・切り戻し。空データも許容', () => {
  for (let n = 1; n <= source.length; n++) {
    const checkpoint = JSON.parse(JSON.stringify(migrate(source, null, n)));
    const complete = migrate(source, checkpoint);
    assert.deepEqual(complete, data);
    assert.deepEqual(migrate(source, complete), data);
    assert.deepEqual(rollback(complete, source), source);
  }
  assert.deepEqual(rollback(migrate([]), []), []);
  assert.throws(() => migrate([...source, source[0]]), /DUPLICATE_MEMBER/);
  assert.throws(() => migrate([...source, {...source[0], memberId:'00000003'}]), /DUPLICATE_CONTRACT/);
});

test('LAB-06-B 変更・欠落・余分な行・重複・対応表破損の検出', () => {
  const compare = (rows, register=data.register) => reconcile(source, rows, register).differences;
  assert.deepEqual(compare(data.rows.slice().reverse()), []);
  for (const field of ['branch','feeYen','contract']) {
    const rows = structuredClone(data.rows);
    rows[0][field] = rows[1][field];
    assert.ok(compare(rows).some(([label]) => label === field));
  }
  assert.ok(compare(data.rows.slice(1)).some(([label]) => label === 'missing'));
  assert.ok(compare([...data.rows, first]).some(([label]) => label === 'duplicate'));
  assert.ok(compare([...data.rows, {...first, memberId:'000100000000'}]).some(([label]) => label === 'extra'));
  assert.ok(compare(data.rows, []).some(([label]) => label === 'external'));
});

test('LAB-07 画面データの法人・支店・ロール別アクセス', () => {
  for (const [row, view] of [[source[0], legacyScreen], [first, screen]]) {
    assert.equal(view(clerk, row).renew, true);
    assert.equal(view(boss, row).renew, false);
    assert.equal(view({...clerk, role:'reader'}, row).renew, false);
    for (const change of [{role:'unknown'}, {tenant:'B'}, {branch:'02'}]) {
      assert.equal(view({...clerk,...change}, row), null);
    }
  }
});

test('LAB-09 変更後の構成に古い再開点やバックアップを誤適用しない', () => {
  const changed = fixture();
  changed[0].feeYen++;
  assert.throws(() => migrate(changed, data), /SOURCE_CHANGED/);
  assert.throws(() => rollback(data, changed), /BACKUP_CHANGED/);
  for (const part of ['rows','register']) {
    const corrupt = structuredClone(data);
    corrupt[part][0].memberId = '100000000000';
    assert.throws(() => migrate(source, corrupt), /BAD_CHECKPOINT/);
    assert.throws(() => rollback(corrupt, source), /TARGET_CHANGED/);
  }
});

test('LAB-00/08/10 3回分の時刻依存値以外の証跡が再現できる', () => {
  const saved = JSON.parse(readFileSync(new URL('../lab/evidence.json', import.meta.url)));
  const repeated = repeat();
  for (const report of [saved, repeated]) {
    assert.equal(report.steps.length, 11);
    assert.equal(report.timings.length, 3);
    for (const {scanMs,indexMs} of report.timings) {
      assert.equal(scanMs.length, 5);
      assert.equal(indexMs.length, 5);
    }
  }
  assert.deepEqual(repeated.steps, saved.steps);
  assert.equal(repeated.inputSha256, saved.inputSha256);
});

test('LAB-03B 同月に契約だけ替えた重複を拒否。再申請を古い参照で承認させない', () => {
  const ledger = new Renewals();
  const submit = (contract = first.contract, month = '2027-01') =>
    ledger.request(clerk, {...first, contract}, month);
  const initial = submit();
  assert.throws(() => submit('K0005'), /DUPLICATE_REQUEST/);
  ledger.decide(boss, initial, 'RETURNED');
  const second = submit();
  assert.notEqual(initial, second);
  assert.throws(() => ledger.decide(boss, initial, 'ACCEPTED'), /BAD_TRANSITION/);
  assert.throws(() => submit('K0005'), /DUPLICATE_REQUEST/);
  ledger.decide(boss, second, 'ACCEPTED');
  assert.throws(() => submit('K0005'), /DUPLICATE_REQUEST/);
  assert.equal(ledger.history.length, 4);
  assert.ok(submit('K0005', '2027-02'));
  assert.ok(ledger.request({...clerk,tenant:'B'}, {...first,tenant:'B'}, '2027-01'));
});

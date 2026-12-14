import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { digest, fixture, key, legacyRecord, partnerRecord, nextId, migrate, rollback,
  legacyScreen, screen, reconcile, nightly, Renewals, issue, settle, cancel, NumberMap, ImportLedger } from './model.mjs';

function benchmark(count = 2048) {
  const members = Array.from({length: count}, (_, i) => ({
    tenant: i % 2 === 0 ? 'A' : 'B', branch: '01', memberId: String(i).padStart(12, '0'), contract: 'K' + (10000 + i), feeYen: i
  }));
  const contracts = members.map(({tenant, memberId, contract}) => ({tenant, memberId, contract})).reverse();
  const reference = nightly(members, contracts, false);
  assert.deepEqual(nightly(members, contracts, true), reference);
  const timings = { scanMs: [], indexMs: [] };
  for (let pass = 0; pass < 5; pass++) {
    for (const indexed of pass % 2 ? [true, false] : [false, true]) {
      const start = performance.now();
      const result = nightly(members, contracts, indexed);
      const elapsed = performance.now() - start;
      assert.deepEqual(result, reference);
      timings[indexed ? 'indexMs' : 'scanMs'].push(Number(elapsed.toFixed(3)));
    }
  }
  return { count, sha256: digest(reference), ...timings };
}

export function run() {
  const steps = [];
  function verify(story, requirement, method, observation) {
    const sprint = steps.length;
    const id = String(sprint).padStart(2, '0');
    steps.push({ sprint, story: 'LAB-US-' + id, test: 'LAB-TC-' + id, title: story, requirement, method,
      checked: observation(), humanReview: '未実施' });
  }

  const old = fixture();
  const target = migrate(old);
  const member = target.rows[0];
  const numbers = new NumberMap(target.register);
  const staff = { tenant: 'A', branch: '01', role: 'clerk', id: 'operator' };
  verify('合成データ再現', 'A10', 'fixture, migrate', () => {
    assert.deepEqual(fixture(), old);
    assert.equal(new Set(old.map(key)).size, 4);
    assert.deepEqual(target, migrate(fixture()));
    return { rows: old.length, sourceSha256: target.snapshot, keys: old.map(key) };
  });

  verify('旧仕様と現行動作の矛盾', 'A02', 'legacyRecord, legacyScreen', () => {
    const spec = readFileSync(new URL('legacy/spec.md', import.meta.url), 'utf8');
    assert.match(spec, /先頭の0.*省略/);
    assert.match(spec, /同じ法人の全利用者/);
    assert.equal(legacyRecord(old[0]), '000012340000001005');
    assert.equal(legacyScreen({...staff, branch: '02'}, old[0]), null);
    return { fixed: legacyRecord(old[0]), crossBranch: '閲覧不可', decision: '旧仕様の正誤を業務責任者に確認' };
  });

  verify('先頭ゼロ、採番、帳票、夜間処理、8桁連携', 'A02', 'nextId, partnerRecord, nightly', () => {
    assert.equal(member.memberId, '000000001234');
    assert.equal(nextId('000099999999'), '000100000000');
    assert.equal(partnerRecord(member, numbers).record, legacyRecord(old[0]));
    const fresh = { ...member, memberId: '123400001234', legacyId: '00001234' };
    assert.equal(partnerRecord(fresh, numbers).state, 'HOLD');
    const mixed = [...target.rows, fresh].map(row => partnerRecord(row, numbers));
    const counts = { input: mixed.length, ready: mixed.filter(r => r.state === 'READY').length,
      hold: mixed.filter(r => r.state === 'HOLD' && !Object.hasOwn(r, 'record')).length };
    assert.equal(counts.input, counts.ready + counts.hold);
    assert.deepEqual(counts, { input: 5, ready: 4, hold: 1 });
    const report = nightly(target.rows, target.rows);
    assert.equal(report[0], 'A,000000001234,K0001,1005');
    return { register: target.register, old: old[0].memberId, next: member.memberId, report, counts, unmapped: partnerRecord(fresh, numbers) };
  });

  verify('契約更新と職務分離', 'A10', 'Renewals', () => {
    const manager = { ...staff, role: 'approver', id: 'manager' };
    const workflow = new Renewals();
    const request = () => workflow.request(staff, member, '2027-01');
    const ref = request();
    assert.throws(request, /DUPLICATE_REQUEST/);
    const anotherContract = () => workflow.request(staff, {...member, contract:'K0005'}, '2027-01');
    assert.throws(anotherContract, /DUPLICATE_REQUEST/);
    assert.throws(() => workflow.decide({...manager, id: staff.id}, ref, 'ACCEPTED'), /FORBIDDEN/);
    workflow.decide(manager, ref, 'RETURNED');
    const resubmitted = request();
    assert.notEqual(ref, resubmitted);
    assert.throws(() => workflow.decide(manager, ref, 'ACCEPTED'), /BAD_TRANSITION/);
    workflow.decide(manager, resubmitted, 'ACCEPTED');
    assert.throws(request, /DUPLICATE_REQUEST/);
    assert.throws(anotherContract, /DUPLICATE_REQUEST/);
    return { simulation: '架空の契約処理', states: workflow.history.map(entry => entry.state),
      separateReferences: ref !== resubmitted, rejected: ['同月の別契約', '差戻し済みの参照'] };
  });

  verify('請求の端数・消込・取消', 'A10', 'issue, settle, cancel', () => {
    const historical = issue(member, '2026-10', 25, 1);
    const bill = issue(member, '2026-11', 25);
    assert.equal(historical.total, 1005);
    assert.equal(bill.total, 905);
    assert.throws(() => issue(member, '2026-11', 26), /AFTER_CUTOFF/);
    const paid = settle(settle(bill, 900), 5);
    assert.equal(paid.state, 'PAID');
    assert.throws(() => cancel(paid), /PAID_OR_PARTIAL/);
    assert.equal(cancel(bill).state, 'CANCELLED');
    return { historical, bill, paid };
  });

  verify('再送と異常データ', 'A03', 'ImportLedger, legacyRecord', () => {
    const ledger = new ImportLedger(numbers);
    const receive = line => ledger.receive('A', 'message-1', line);
    const first = receive(legacyRecord(old[0]));
    assert.equal(first.memberId, member.memberId);
    assert.equal(receive(legacyRecord(old[0])).state, 'REPLAY');
    assert.throws(() => receive(legacyRecord(old[1])), /CONFLICTING_REPLAY/);
    assert.throws(() => receive('00001234'), /BAD_FIXED_WIDTH/);
    return { first, replay: '重複排除', conflict: '拒否' };
  });

  verify('中断・再実行・差異検出・切り戻し', 'A03', 'migrate, reconcile, rollback', () => {
    const interrupted = migrate(old, null, 2);
    const resumed = migrate(old, JSON.parse(JSON.stringify(interrupted)));
    assert.equal(interrupted.complete, false);
    assert.deepEqual(migrate(old, resumed), target);
    const comparison = reconcile(old, resumed.rows, resumed.register);
    assert.deepEqual(comparison.differences, []);
    assert.deepEqual(comparison.feeYen, ['15604', '15604']);
    const damaged = structuredClone(resumed);
    damaged.rows[0].feeYen += 1;
    const drift = reconcile(old, damaged.rows, damaged.register);
    assert.ok(drift.differences.some(([field]) => field === 'feeYen'));
    assert.throws(() => rollback(damaged, old), /TARGET_CHANGED/);
    const restored = rollback(resumed, old);
    assert.deepEqual(restored, old);
    return { interruptedAt: interrupted.rows.length, comparison, driftDetected: drift.feeYen,
      restoredSha256: digest(restored) };
  });

  verify('画面用データと権限の現新比較', 'A03', 'legacyScreen, screen', () => {
    const before = legacyScreen(staff, old[0]), after = screen(staff, member);
    assert.deepEqual(after, { ...before, id: '0000' + before.id });
    assert.equal(screen(staff, target.rows[2]), null);
    assert.equal(screen({...staff, role: 'reader'}, member).renew, false);
    return { before, after, crossTenant: '閲覧不可', browser: '未検証' };
  });

  verify('夜間処理の検索方式比較', 'A10', 'nightly', benchmark);

  verify('仕様変更時に古い再開点を拒否', 'A07', 'migrate, reconcile', () => {
    const changed = fixture();
    changed[0].feeYen = 2010;
    const checkpoint = migrate(old, null, 1);
    assert.throws(() => migrate(changed, checkpoint), /SOURCE_CHANGED/);
    const fresh = migrate(changed);
    assert.deepEqual(reconcile(changed, fresh.rows, fresh.register).differences, []);
    return { discarded: checkpoint.snapshot, restart: fresh.snapshot, crossProductHandoff: '未検証' };
  });

  verify('回帰と引き継ぎ', 'A10', 'fixture, migrate, nightly, reconcile', () => {
    const repeated = migrate(fixture());
    assert.deepEqual(repeated, target);
    assert.deepEqual(nightly(repeated.rows, repeated.rows), steps[2].checked.report);
    assert.deepEqual(reconcile(old, repeated.rows, repeated.register).differences, []);
    return { targetSha256: digest(repeated.rows), status: 'モデル再実行一致。納品物・人間受入は別途確認' };
  });

  const sources = ['model.mjs', 'run.mjs', 'legacy/spec.md', 'legacy/members.csv'];
  return { scope: 'Node.js内の架空データによるモデル試験。製品、実DB、業務判断、納品の合格は含まない',
    environment: [process.version, process.platform, process.arch],
    inputSha256: digest(sources.map(file => readFileSync(new URL(file, import.meta.url), 'utf8'))), steps };
}

export function repeat() {
  const trials = Array.from({ length: 3 }, () => run());
  const timings = trials.map(({steps}) => {
    const {scanMs, indexMs} = steps[8].checked;
    delete steps[8].checked.scanMs;
    delete steps[8].checked.indexMs;
    return {scanMs, indexMs};
  });
  for (const result of trials.slice(1)) assert.deepEqual(result, trials[0]);
  return { ...trials[0], identicalNonTimingResults: trials.length, timings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(repeat(), null, 2));

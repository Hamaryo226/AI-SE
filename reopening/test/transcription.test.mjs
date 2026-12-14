import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Reconstruct the inputs from the handoff alone, without the evaluator or answer key.
const read = name => readFileSync(new URL(`../example/${name}`, import.meta.url), 'utf8');
const task = read('task.md');
const digest = text => hash('sha256', Buffer.from(text, 'utf8'), 'hex');
const [, project, story] = task.match(/案件 \*\*(P\d+)\*\*、ストーリー \*\*(ST\d+)\*\*/);
assert.ok(task.includes(`すべて案件 ${project}、ストーリー ${story} の回答です。`));

function table(header, count) {
  const lines = task.split(/\r?\n/);
  const start = lines.indexOf(`|${header}|`);
  assert.ok(start >= 0, header);
  const rows = [];
  for (let i = start + 2; lines[i]?.startsWith('|'); i++) {
    const cells = lines[i].slice(1, -1).split('|');
    assert.equal(cells.length, header.split('|').length, lines[i]);
    rows.push(cells);
  }
  assert.equal(rows.length, count, header);
  return rows;
}

const items = table('項目|照合対象|影響区分|前提|担当 owner|基準版|差分', 8)
  .map(([id, , category, needs, owner, version, patch]) => ({
    id, category, owner, needs: needs === 'なし' ? [] : needs.split('、'),
    base: digest(version), patch: patch === '差分なし' ? null : digest(patch),
  }));
const issues = table('起点|対象項目|照会先|解除条件ID|解除条件', 4)
  .map(([id, target, owner, condition]) => ({ id, target, owner, condition }));

test('中断時の台帳と照会台帳の転記', () => {
  assert.deepEqual(JSON.parse(read('plan.json')), { project, story, items, issues });
});

const exceptions = table('時点|項目|その時点の例外', 5);
const receipts = table('時点|回答ID|訂正元|起点|対象項目|基準版|照会先|条件ID|回答内容', 9);
const stages = ['S1', 'S2', 'S3'];
for (const [at] of [...exceptions, ...receipts]) assert.ok(stages.includes(at), at);

for (const stage of stages) {
  test(`${stage} の独立した現況と受信順の累積回答の転記`, () => {
    const current = items.map(({ category, ...item }) => ({ ...item, outcome: 'known' }));
    for (const [at, id, change] of exceptions) {
      if (at !== stage) continue;
      const row = current.find(item => item.id === id);
      assert.ok(row, id);
      const owner = change.match(/^担当が (\w+) に変更$/);
      const patch = change.match(/^差分が「(.+)」に変更$/);
      const version = change.match(/^基準版が (V\d+) に変更$/);
      if (owner) row.owner = owner[1];
      else if (patch) row.patch = digest(patch[1]);
      else if (version) row.base = digest(version[1]);
      else if (change === '読取がタイムアウトし、結果不明') row.outcome = 'unknown';
      else if (change === '同じ項目IDで2件を検出。両方とも担当・基準版・差分は中断時と一致') current.push({ ...row });
      else assert.fail(change);
    }

    const answers = receipts.filter(([at]) => stages.indexOf(at) <= stages.indexOf(stage))
      .map(([, id, previous, issue, target, version, owner, condition, content]) => {
        assert.match(content, /。(未解消|解消)$/);
        return {
          id, project, story, issue, target, owner, condition, base: digest(version),
          replaces: previous === 'なし' ? null : previous,
          state: content.endsWith('未解消') ? 'open' : 'closed',
        };
      });
    const snapshot = JSON.parse(read(`${stage}.json`));
    // Duplicate observations count, but only the receipt log specifies an order.
    const byId = (a, b) => a.id.localeCompare(b.id);
    snapshot.current.sort(byId);
    assert.deepEqual(snapshot, { project, story, current: current.sort(byId), answers });
  });
}

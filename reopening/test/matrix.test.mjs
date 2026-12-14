import { test } from 'node:test';
import { reopen } from '../reopen.mjs';

const scope = { project: 'P', story: 'T' };
const ids = ['I1', 'I2', 'I3'];
const issues = ids.map((target, i) => ({
  id: `Q${i + 1}`, target, owner: 'xyz'[i], condition: `C${i + 1}`,
}));
const has = (mask, bit) => (mask & (1 << bit)) !== 0;

function dependencies(edges) {
  return ids.map((_, i) => ids.map((_, j) => has(edges, i * ids.length + j)));
}

function closure(matrix) {
  // 長さ1以上の経路だけを数える。対角成分が真になるのは循環の構成員だけ。
  const reach = matrix.map(row => row.slice());
  for (let k = 0; k < ids.length; k++) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = 0; j < ids.length; j++) {
        reach[i][j] ||= reach[i][k] && reach[k][j];
      }
    }
  }
  return reach;
}

test('3項目の全依存グラフで未解消の起点・結果不明・循環の伝播を照合する', t => {
  let cases = 0;
  for (let edges = 0; edges < 512; edges++) {
    const matrix = dependencies(edges);
    const reach = closure(matrix);
    const items = ids.map((id, i) => ({
      id, owner: 'abc'[i], base: 'abc'[i].repeat(64), patch: null,
      needs: ids.filter((_, j) => matrix[i][j]), category: '未調査',
    }));
    const plan = { ...scope, items, issues: issues.slice().reverse() };
    const reports = issues.map(({ id, target, owner, condition }, i) => ({
      ...scope, id: `A${i + 1}`, issue: id, target, owner, condition,
      base: items[i].base, replaces: null, state: 'closed',
    }));

    for (let closed = 0; closed < 8; closed++) {
      const answers = reports.filter((_, i) => has(closed, i));
      for (let unknown = 0; unknown < 8; unknown++) {
        const current = items.map(({ category, ...item }, i) => ({
          ...item, outcome: has(unknown, i) ? 'unknown' : 'known',
        }));
        const expected = ids.map((id, i) => {
          const upstream = j => i === j || reach[i][j];
          const unresolved = issues.filter((_, j) => upstream(j) && !has(closed, j));
          const conflicts = ids.filter((_, j) => upstream(j) && (has(unknown, j) || reach[j][j]));
          return {
            id, issues: unresolved.map(issue => issue.id), conflicts,
            inspect: unresolved.length === 0 && conflicts.length === 0,
          };
        });
        const { rows, execute } = reopen(plan, { ...scope, current, answers });
        const actual = rows.map(({ id, issues, conflicts, inspect }) => ({
          id, issues, conflicts, inspect,
        })).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
        t.assert.deepStrictEqual(
          { rows: actual, execute }, { rows: expected, execute: false },
          `edges=${edges} closed=${closed} unknown=${unknown}`,
        );
        cases++;
      }
    }
  }
  t.assert.strictEqual(cases, 32768);
});

import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const lines = readFileSync(new URL('./task/exam.md', import.meta.url), 'utf8')
  .split(/\r?\n/).map(line => line.trim());

function table(firstColumn) {
  const cells = line => line.slice(1, -1).split('|').map(cell => cell.trim());
  const start = lines.findIndex(line => line.startsWith('|') && cells(line)[0] === firstColumn);
  assert.ok(start >= 0);
  const columns = cells(lines[start]);
  const rows = [];
  for (let i = start + 2; lines[i]?.startsWith('|'); i++) {
    const values = cells(lines[i]);
    assert.equal(values.length, columns.length);
    rows.push(Object.fromEntries(columns.map((name, j) => [name, values[j]])));
  }
  assert.ok(rows.length > 0);
  return rows;
}

const applications = table('行ID');
const plans = table('案');
const allIds = applications.map(row => row.行ID).sort();
assert.equal(new Set(allIds).size, allIds.length);

function ranking(method) {
  assert.ok(['集客', '短時間'].includes(method));
  function key(row) {
    const repeat = Number(row.登壇 === '再');
    const demand = -Number(row.指名数);
    const setup = Number(row.準備分);
    const primary = method === '集客' ? [repeat, demand, setup] : [setup, repeat, demand];
    return [...primary, Number(row.受付回), row.行ID];
  }
  return (a, b) => {
    const left = key(a), right = key(b);
    for (let i = 0; i < left.length; i++) {
      if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
    }
    return 0;
  };
}

function allocate(plan) {
  const hold = [], excluded = [], candidates = [];
  for (const row of applications) {
    const inspection = row.行ID === plan.検査訂正 ? '可' : row.検査;
    const requirements = [row.同意];
    if (row.機材 === '持込') requirements.push(inspection);
    if (requirements.includes('否')) {
      excluded.push(row.行ID);
    } else if (requirements.includes('未') || [row.指名数, row.準備分, row.受付回].includes('-')) {
      hold.push(row.行ID);
    } else {
      candidates.push(row);
    }
  }
  candidates.sort(ranking(plan.順位方式));
  const chosen = new Set();
  const total = Number(plan.総枠);
  function fill(pool, target) {
    for (const row of pool) {
      if (chosen.size >= target || chosen.size >= total) break;
      if (chosen.has(row)) continue;
      const count = field => [...chosen].filter(prior => prior[field] === row[field]).length;
      if (count('会社') >= Number(plan.会社上限) || count('分野') >= Number(plan.分野上限)) continue;
      chosen.add(row);
    }
  }
  fill(candidates.filter(row => row.分野 === plan.先行分野), Number(plan.先行枠));
  fill(candidates, total);

  const selected = Array.from(chosen, row => row.行ID);
  const wait = candidates.filter(row => !chosen.has(row)).map(row => row.行ID);
  assert.deepEqual([...selected, ...wait, ...hold, ...excluded].sort(), allIds);
  return { id: plan.案, selected, wait, hold: hold.sort(), excluded: excluded.sort() };
}

console.log(JSON.stringify({ cases: plans.map(allocate) }));

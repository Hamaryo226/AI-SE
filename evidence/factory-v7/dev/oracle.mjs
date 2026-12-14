import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const question = readFileSync(new URL('question.md', import.meta.url), 'utf8');
const minute = time => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};
const [, start, end] = question.match(/測定時間は (\d\d:\d\d)〜(\d\d:\d\d)/);
const target = Number(question.match(/([\d]+\.\d\d)% 以上/)[1].replace('.', ''));
const events = question.split('\n').filter(line => /^\| [HM]\d+ \|/.test(line)).map(line => {
  const [, id, kind, from, to] = line.split('|').map(s => s.trim());
  assert.ok(['利用不能', '予定保守・承認済み', '予定保守・承認待ち'].includes(kind));
  assert.ok(minute(from) < minute(to));
  return { id, kind, from: minute(from), to: minute(to) };
});
assert.equal(events.length, 7);
assert.deepEqual(events.filter(e => e.kind === '予定保守・承認待ち').map(e => e.id), ['M2']);

const rows = ['A', 'B'].map(id => {
  let den = 0, down = 0;
  for (let t = minute(start); t < minute(end); t++) {
    const active = events.filter(e => e.from <= t && t < e.to);
    if (active.some(e => e.kind === '予定保守・承認済み' || (id === 'A' && e.id === 'M2'))) continue;
    den++;
    if (active.some(e => e.kind === '利用不能')) down++;
  }
  const scaled = (den - down) * 10000;
  const decision = den === 0 ? '保留' : scaled >= target * den ? '達成' : '未達';
  const rate = den === 0 ? null : (Math.floor((2 * scaled + den) / (2 * den)) / 100).toFixed(2);
  return { case: id, den, down, rate, decision };
});
console.log(JSON.stringify(rows));

import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('./question.md', import.meta.url), 'utf8');
const minute = time => {
  const [h, m] = time.split(':').map(Number);
  assert(Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h < 24 && m >= 0 && m < 60);
  return h * 60 + m;
};
const table = prefix => source.split(/\r?\n/)
  .filter(line => line.startsWith('| ' + prefix) && /\d/.test(line))
  .map(line => line.split('|').slice(1,-1).map(x => x.trim()))
  .map(([id, label, ...times]) => [id, label, ...times.map(minute)]);
const maintenance = table('M');
const incidents = table('F');
assert.equal(maintenance.length, 3);
assert.equal(incidents.length, 13);
const [, start, end] = source.match(/測定枠は (\d\d:\d\d)–(\d\d:\d\d)/);
const stop = (t, channel) => incidents.some(([, c, a, b]) => channel === c && a <= t && t < b);
function evaluate(id) {
  let den = 0, down = 0, run = 0;
  for (let t = minute(start); t < minute(end); ++t) {
    const excluded = maintenance.some(([, status, a, b, c, d]) =>
      status === '承認済' && a <= t && t < b && (id === 'B' || (c <= t && t < d)));
    if (!excluded) ++den;
    const x = stop(t, 'X'), y = stop(t, 'Y');
    const candidate = !excluded && (id === 'C' ? x || y : x && y);
    run = candidate ? run + 1 : 0;
    if (run === 4) down += 4;
    if (run > 4) ++down;
  }
  if (!den) return {case:id, den, down, rate:null, decision:'保留'};
  const numerator = (den - down) * 10000;
  const rounded = Math.floor((2 * numerator + den) / (2 * den));
  const rate = (rounded / 100).toFixed(2);
  const rawPass = numerator >= 9915 * den;
  const displayPass = rounded >= 9915;
  const decision = id === 'D' && rawPass !== displayPass ? '保留' : rawPass ? '達成' : '未達';
  return {case:id, den, down, rate, decision};
}
console.log(JSON.stringify(Array.from('ABCD', evaluate)));

import { readFileSync } from 'node:fs';

const id = process.argv[2] ?? 'request';
if(!['request','AD','BE','CF'].includes(id)) throw Error('対象外の試験です');
const source = readFileSync(new URL('../inputs/'+id+'.md', import.meta.url), 'utf8');
const block = source.match(/^```json\s+([\s\S]+?)^```\s*$/m);
if (!block) throw new Error('入力のJSONブロックがありません');
const { contracts, readings } = JSON.parse(block[1]);

function count(rows) {
  const latest = rows.toSorted((l, r) => r.v - l.v);
  const first = latest[0];
  const fields = first.event === 'X' ? ['event', 'a', 'b', 'out', 'in'] : ['event', 'a', 'b'];
  for (const other of latest.slice(1)) {
    if (other.v < first.v) break;
    if (fields.some(k => first[k] !== other[k])) return '競合';
  }
  if (fields.some(k => first[k] === null)) return '欠測';

  const { a, b, event } = first;
  switch (event) {
    case 'N': return b >= a ? b - a : '不整合';
    case 'R': return b < a ? 10000 - (a - b) : '不整合';
    case 'X':
      if (first.out < a || b < first.in) return '不整合';
      return (first.out - a) + (b - first.in);
    default: throw new Error('未知の検針区分');
  }
}

function price(pages) {
  // 1円を5等分し、100枚超は8単位、150枚超はさらに4単位を加算。
  const fifths = 8 * Math.max(0, pages - 100) + 4 * Math.max(0, pages - 150);
  return (fifths - fifths % 5) / 5;
}

const grouped = Map.groupBy(readings, row => row.c);
const result = contracts.map(c => {
  const machines = Map.groupBy(grouped.get(c), row => row.d);
  const units = [...machines.keys()].sort().map(d => [d, count(machines.get(d))]);
  if (units.some(([, n]) => typeof n !== 'number')) return { c, units, pages: null, yen: null };
  const pages = units.reduce((total, [, n]) => total + n, 0);
  return { c, units, pages, yen: price(pages) };
});
console.log(JSON.stringify(result));

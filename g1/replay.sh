#!/bin/sh
# Run from the repository root. Keep all replay output outside the evidence directory.
set -eu
node -e "require('node:assert/strict').equal(process.versions.node.split('.')[0],'24')"
work=$(mktemp -d "${TMPDIR:-/tmp}/ai-se-g1.XXXXXXXX")
echo "Replay: $work"
mkdir "$work/g1"
for dir in ridge dispatch member-system; do
  ln -s "$PWD/$dir" "$work/$dir"
done
cp g1/run.mjs g1/original.mjs g1/day.test.mjs "$work/g1/"
cp g1/evidence/unguarded.txt "$work/g1/day.mjs"

node cross-review/check.mjs > "$work/baseline.json"
cmp g1/evidence/baseline.json "$work/baseline.json"
node --test cross-review/check.test.mjs
node "$work/g1/run.mjs" > "$work/red.json"
status=0
node --test --test-reporter=tap "$work/g1/day.test.mjs" > "$work/red.tap" 2>&1 || status=$?
test "$status" = 1
grep '^not ok .*T30 .*creation' "$work/red.tap"
grep '^not ok .*T30 .*preflight' "$work/red.tap"
grep '^# fail 2$' "$work/red.tap"
node g1/run.mjs > "$work/green.json"
node --test g1/day.test.mjs
# Compare every observation. The Node patch release and OS may differ.
node --input-type=module - "$work" <<'JS'
import assert from 'node:assert/strict'
import {isDeepStrictEqual as equal} from 'node:util'
import {readFileSync} from 'node:fs'
import {classify} from './cross-review/check.mjs'
const read = path => JSON.parse(readFileSync(path,'utf8'))
for (const phase of ['red','green']) {
  const {expected,runs} = read(process.argv[2]+'/'+phase+'.json')
  const saved = read('g1/evidence/'+phase+'.json')
  assert.deepEqual(expected,saved.expected)
  assert.deepEqual(runs,saved.runs)
  for (const r of runs) {
    if (r.id === 'T30' && r.exchange === 'none') continue
    const held = r.prepared?.filter(row => row.state === 'HOLD')
    const conditions = r.id === 'T28' ? [
      // Full tuples are asserted in day.test.mjs. Project the three observation columns here.
      equal(r.prepared.filter(row => row.state === 'READY'),expected.T28.rows.slice(0,4)),
      held.length === 1 && held[0].id === '123400001234',
      held[0]?.reason === 'ID_MAP_REQUIRED' && held[0].payload === null
    ] : [
      equal(r.differences.map(d => d.contract),['K0001','K0005']),
      r.starts.length === 0, r.receipts.length === 0
    ]
    const verdict = classify(r.id,conditions)
    console.log(phase,r.id,r.exchange,conditions,verdict)
    assert.equal(verdict,phase === 'red' && r.id === 'T30' ? '不合格' : '合格候補')
  }
}
JS

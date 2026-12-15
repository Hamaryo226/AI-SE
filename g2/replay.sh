#!/bin/sh
set -eu
node -e "require('node:assert/strict').equal(process.versions.node.split('.')[0],'24')"
out=$(mktemp -d "${TMPDIR:-/tmp}/ai-se-g2.XXXXXXXX")
echo "Output $out"
shasum -a 256 -c g1/evidence/files.sha256 > "$out/g1-check.log"
sh g1/replay.sh > "$out/g1.log"
echo 'G1 replay OK'
node g2/collect.mjs > "$out/observed.json"
cmp g2/evidence/observed.json "$out/observed.json"
node g2/classify.mjs "$out/observed.json" > "$out/catalog.json"
cmp g2/evidence/catalog.json "$out/catalog.json"
node g2/index.mjs > "$out/index.md"
cmp g2/evidence/index.md "$out/index.md"
echo '86 files and 512 tests, original and instrumented runs OK'
node g2/mutations.mjs > "$out/mutations.log"
grep -E '^fault=|^not ok' "$out/mutations.log"
node g2/children.mjs > "$out/children.json"
cmp g2/evidence/children.json "$out/children.json"
node g2/audit.mjs > "$out/plan.json"
node --input-type=module - "$out" <<'JS'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const read=dir=>JSON.parse(readFileSync(dir+'/plan.json'))
const {environment,...live}=read(process.argv[2])
const {environment:prior,...saved}=read('g2/evidence')
assert.deepEqual(live,saved)
console.log(environment,live.summary)
console.log(live.cases.length,'cases, 13 parents / 36 unique conditions, accounting',live.accounting.decision)
JS

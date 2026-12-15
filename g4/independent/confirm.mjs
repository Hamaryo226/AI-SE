import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const read=f=>fs.readFileSync(new URL(f,import.meta.url),'utf8')
const json=f=>JSON.parse(read(f+'.json'))
const tests=read('regression.tap').split(/\r?\n/).filter(x=>/^ok \d+ - /.test(x))
const testsHash=createHash('sha256').update(tests.join('\n')).digest('hex')
const local=JSON.parse(fs.readFileSync('evidence/local.json'))
assert.equal(local.trials.length,3)
for(const t of local.trials){
  assert.equal(t.passed,tests.length)
  assert.equal(t.testsHash,testsHash)
}
const upgrade=json('upgrade')
assert.ok(upgrade.originalFilesRestored && upgrade.updateAndRollback && upgrade.verifiedPlans.length===7)
for(const p of upgrade.verifiedPlans){
  const files=p.changes.filter(x=>!x.path.startsWith('.ai-se/state/'))
  assert.ok(files.length && files.every(x=>x.path.endsWith('/skills/ai-se-skill-factory/SKILL.md')))
}
const cases=json('children')
const conditions=new Set(cases.flatMap(c=>c.children.map(y=>y.condition))).size
assert.equal(conditions,36)
assert.ok(cases.every(c=>c.verdict==='合格候補'))
console.log(JSON.stringify({tests:tests.length,testsHash,conditions,trials:cases.length,plans:upgrade.verifiedPlans.length},null,2))

import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const base=resolve(process.argv[2])
const up=resolve(process.argv[3])
const sha=d=>createHash('sha256').update(d).digest('hex')
const plans={}
for(const file of readdirSync(up).filter(f=>f.endsWith('.json'))){
  const raw=readFileSync(join(up,file))
  const data=JSON.parse(raw)
  assert.equal(data.release,'0.16.42')
  assert.equal(data.archive,sha(readFileSync(join(up,'AI-SE-'+data.previous+'-preview.zip'))))
  assert.equal(data.originalFilesRestored,true)
  assert.equal(data.verifiedPlans.length,7)
  if(data.previous==='0.16.41')assert.equal(data.verifiedPayloadChanges,0)
  plans[data.previous]=sha(JSON.stringify(data.verifiedPlans))
  writeFileSync(join(base,'evidence',file),raw)
}
assert.equal(Object.keys(plans).length,12)
const test=join(base,'test/upgrade.test.mjs')
const pins=JSON.parse(readFileSync(new URL('plans.json',import.meta.url)))
assert.deepEqual(plans,pins)
writeFileSync(test,readFileSync(test,'utf8').replace(/const planDigests=\{[^}]+\}/,'const planDigests='+JSON.stringify(pins,null,2)))
const docs=join(base,'docs/upgrade.md')
writeFileSync(docs,readFileSync(docs,'utf8').replace('ロックによる拒否を22件','ロックによる拒否を24件'))

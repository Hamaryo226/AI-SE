import { createHash } from "node:crypto"
import { spawnSync } from 'node:child_process'
import { mkdtempDisposableSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

using temp = mkdtempDisposableSync(join(tmpdir(),'g5-'))
const summary = {}
for (const [name,tool,args,total] of [['field','field-coverage',[],66],['office','office-field',['1','3'],24]]) {
  const run = (cmd,extra,code) => {
    const r = spawnSync(process.execPath,['tools/'+tool+'.mjs',cmd,join(temp.path,name),...extra],
      {cwd:new URL('../ridge/',import.meta.url),encoding:'utf8'})
    assert.equal(r.status,code,r.stderr)
    return JSON.parse(r.stdout)
  }
  run('prepare',args,0)
  const report = run('report',[],2)
  const baseline = JSON.parse(readFileSync(new URL('../ridge/evidence/'+name+'.json',import.meta.url)))
  const {recorded,unverified} = report.deliverables ?? report
  assert.deepEqual([report.release,report.readyForReview,recorded,unverified],['0.16.35',false,0,total])
  // The saved Office baseline has no sheets. Verify each generated sheet separately.
  if (name === "office") {
    assert.equal(report.results.length,8)
    for (const row of report.results) {
      const bytes = readFileSync(join(temp.path,name,row.id+".json"))
      assert.equal(row.sheetSHA256,createHash("sha256").update(bytes).digest("hex"))
      delete row.sheetSHA256
    }
  }
  assert.deepEqual(report,baseline)
  summary[name] = {release:report.release,prepare:0,report:2,observationsMatch:true,verifiedSheetHashes:report.results?.length,recorded,unverified,
    missingHandoffs:report.handoffs?.missing.length,readyForReview:report.readyForReview}
}
console.log(JSON.stringify(summary,null,2))

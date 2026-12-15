import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {candidate,digest} from './candidate.mjs'
import {audit} from '../../g5/verify.mjs'
const dest=resolve(process.argv[2])
mkdirSync(dest)
using temp=mkdtempDisposableSync(join(tmpdir(),'AI-SE-42-'))
const cwd=temp.path
candidate(cwd)
const json=file=>JSON.parse(readFileSync(file))
const read=file=>json(join(dest,'g6',file+'.json'))
execFileSync(process.execPath,[join(import.meta.dirname,'forms.mjs'),dest,digest],{cwd})
const readme=readFileSync(new URL('../2026-12-15/readiness.md',import.meta.url),'utf8')
const ledger=readme.replace('[v0.16.41 候補](../../g4/README.md)','[v0.16.42 候補](../README.md)')
  .replace('170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f',digest)
  .replace('[再現記録](observed/run.json)','[候補の再点検](../evidence/sealed/summary.json)')
  .replaceAll('../../g5/','../../../g5/').replace('(tests.md)','(../../2026-12-15/tests.md)')
  .replace('候補の版と指紋だけが確定','候補の版と指紋を更新。別担当による新版の再現は未了')
  .replace('ridgeのv0.16.35は比較元','ridgeのv0.16.35は過去の統合版、v0.16.41は今回の更新元')
const result=audit(ledger)
assert.deepEqual(result,json('g5/evidence/result.json').ledger)
writeFileSync(join(dest,'readiness.md'),ledger)
const field=read('field-empty'),office=read('office-empty'),comparison=read('comparison'),pilot=read('pilot'),recovery=read('recovery')
for(const obj of [comparison,pilot,recovery]){
  assert.equal(obj.authorized,false)
  assert.equal(obj.zipSHA256,digest)
}
assert.equal(new Set(comparison.assignments.map(r=>[r.slot,r.variant,r.trial].join('/'))).size,200)
assert.equal(recovery.rows.length,8)
assert.equal(new Set(pilot.rows.map(r=>r.id)).size,72)
for(const {id} of field.cells){
  const rows=pilot.rows.filter(p=>p.environment===id)
  assert.equal(rows.length,12)
  assert.equal(new Set(rows.map(p=>p.prompt)).size,4)
  assert.equal(new Set(rows.map(p=>p.prompt+p.trial)).size,12)
  assert.ok(rows.every(p=>p.approvalId===null&&p.loaded===null))
}
assert.equal(read('synthetic').probes.oldRelease,'rejected')
const summary={version:field.release,zip:digest,ledger:result,comparisonSlots:comparison.assignments.length,
  fieldMissing:field.unverified,handoffsMissing:field.handoffs.missing.length,pilotMissing:pilot.rows.length,
  mainMissing:54000,officeMissing:office.deliverables.unverified,recoveryScenarios:recovery.rows.length,
  actualProductRuns:0,humanAcceptance:'pending'}
writeFileSync(join(dest,'summary.json'),JSON.stringify(summary,null,2)+'\n')
console.log(summary)

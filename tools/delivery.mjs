// Re-execute local fixtures only. This command cannot promote a sample to field evidence.
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {base,release} from '../src/distribution.mjs'
import {parseJson,digest} from '../src/policy.mjs'

export function delivery(){
  const evidence={}
  function run(name,record=name,...args){
    const saved=readFileSync(join(base,'evidence',record+'.json'))
    const report=execFileSync(process.execPath,[join(base,'tools',name+'.mjs'),...args],{cwd:base,timeout:30000})
    assert.ok(saved.equals(report),name+' の保存結果不一致')
    evidence[record]=digest(report)
    return parseJson(report)
  }
  const preservation=run('preservation')
  const sync=run('conflicts')
  const render=run('render-review','delivery-v14/render')
  const recheck=run('render-review','delivery-v14/recheck','recheck')
  assert.ok(!recheck.adopted&&recheck.release==='0.14.0')
  const field=run('office-field','runtime-v15/office-field')
  assert.equal(field.release,release)
  for(const report of [preservation,render])assert.equal(report.release,recheck.release)
  const {books}=preservation
  const changes=books.flatMap(b=>b.cases)
  const faults=changes.flatMap(c=>c.detected)
  assert.equal(changes.length,4)
  assert.ok(changes.every(c=>c.changed.length===7&&c.preservedCells===120))
  assert.equal(sync.sourceOverwrites+sync.outputsWhileHeld,0)
  assert.equal(sync.total,sync.held+sync.applied)
  assert.equal(field.readyForReview,false)
  assert.equal(field.deliverables.unverified,24)
  const rendered=Object.values(render.pages).flat()
  assert.equal(rendered.length,9)
  assert.equal(new Set(rendered.map(r=>r.sha256)).size,9)
  const entries=parseJson(readFileSync(join(base,'evidence/delivery-v14/render/layout.json'))).entries
  assert.deepEqual([entries.before.source,entries.cells.source,entries.drawings.source],
    [books[0].original,...books[0].cases.map(r=>r.saved)])
  return {release,criterion:'A06',requirement:'R07',evidence,
    scope:'合成データ。保存画像と文字領域を再検査。Microsoft Office実機・人間の受入は別途確認。',
    preservation:{updates:changes.length,faultsInjected:faults.length,distinctFaults:new Set(faults).size,
      stopped:books.flatMap(b=>b.blocked).length,realVba:'unverified'},
    synchronization:{trials:sync.total,applied:sync.applied,held:sync.held,sourceOverwrites:sync.sourceOverwrites,
      outputsWhileHeld:sync.outputsWhileHeld},
    render:{pages:render.pages.impact.length+render.pages.results.length,slides:render.pages.briefing.length,
      comparisons:rendered.length-6,changedPixels:render.pixelChanges},
    recheck:{pages:Object.values(recheck.pages).flat().length,gapPoints:recheck.gapPoints,adopted:false},
    field:field.deliverables,acceptance:'pending'}
}
if(import.meta.main)console.log(JSON.stringify(delivery(),null,2))

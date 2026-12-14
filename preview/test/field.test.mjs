import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {prepare,report} from '../tools/field.mjs'
import {read,digest} from '../src/policy.mjs'

function setup(t){
  const temp=mkdtempDisposableSync(join(tmpdir(),'環境 試験-'))
  t.after(()=>temp.remove())
  const dir=join(temp.path,'記録')
  const sheets=prepare(dir).map(id=>read(join(dir,id+'.json')))
  const save=sheet=>writeFileSync(join(dir,sheet.id+'.json'),JSON.stringify(sheet))
  function simulate(sheet){
    for(const k of Object.keys(sheet.environment))sheet.environment[k]='fixture'
    sheet.environment.configurationHash=digest('synthetic')
    for(const row of sheet.tests){
      const proof='試験用 '+row.proof
      writeFileSync(join(dir,row.proof),proof)
      Object.assign(row,{status:'合格',observation:'架空の観測',at:'2020-01-01T00:00:00.000Z',sha256:digest(proof)})
    }
    save(sheet)
  }
  return {dir,sheets,simulate,save}
}
test('A04 6環境の未検証、記録充足、不合格と人間の受入を区別',t=>{
  const {dir,sheets,simulate,save}=setup(t)
  const first=report(dir)
  assert.equal(first.cells.length,6)
  assert.ok(first.cells.every(c=>c.remaining.length===11&&c.status==='未検証'))
  assert.equal(first.readyForReview,false)
  for(const sheet of sheets)simulate(sheet)
  assert.equal(report(dir).readyForReview,true)
  assert.equal(report(dir).humanAcceptance,'未判定')
  sheets[2].tests[2].status='不合格'
  save(sheets[2])
  assert.deepEqual(report(dir).cells[2].failures,['E03'])
  assert.equal(report(dir).readyForReview,false)
  assert.throws(()=>prepare(dir))
})
test('A04 証跡差替、対象版変更、ケース間流用、試験除外を集計前に検出',t=>{
  const {dir,sheets,simulate,save}=setup(t)
  const s=sheets[2]
  simulate(s)
  for(const edit of [x=>x.build='other',x=>delete x.environment.extensionVersion,x=>x.tests.pop(),
    x=>x.tests[0].expect='改訂',x=>x.tests[0].status='対象外',x=>x.tests[0].at='',
    x=>x.tests[0].proof=x.tests[1].proof]){
    const copy=structuredClone(s)
    edit(copy)
    save(copy)
    assert.throws(()=>report(dir))
  }
  save(s)
  writeFileSync(join(dir,s.tests[0].proof),'変更後')
  assert.throws(()=>report(dir))
  writeFileSync(join(dir,s.tests[0].proof),'試験用 '+s.tests[1].proof)
  s.tests[0].sha256=s.tests[1].sha256
  save(s)
  assert.throws(()=>report(dir))
})
test('A04 試験票で後の項目が先の不合格を上書きできない',t=>{
  const {dir,sheets,simulate}=setup(t)
  const sheet=sheets[0]
  simulate(sheet)
  const raw=JSON.stringify(sheet).replace('"status":"合格"','"status":"不合格","status":"合格"')
  writeFileSync(join(dir,sheet.id+'.json'),raw)
  assert.throws(()=>report(dir),/重複/)
})

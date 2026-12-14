// Temporary, invented observations exercise the adjudicator only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync,linkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {report as original} from '../tools/field.mjs'
import {fieldCoverage} from '../tools/hook-coverage.mjs'
import {prepare,template,report} from '../tools/field-coverage.mjs'

import {setup} from './field-fixture.mjs'

const cli=(...args)=>spawnSync(process.execPath,[join(base,'tools/field-coverage.mjs'),...args],{encoding:'utf8'})

test('A04・A05・A07・A08 未実施66件と引き継ぎ12経路を保留し、未記入・既存票を区別する',t=>{
  const {dir,ids,plans,sheets,save,store}=setup(t)
  const initial=report()
  assert.deepEqual(report(dir),initial)
  assert.equal(initial.total,66)
  assert.equal(initial.unverified,66)
  assert.equal(initial.recorded,0)
  assert.equal(initial.handoffs.missing.length,12)
  assert.equal(initial.readyForReview,false)
  assert.equal(cli('report',dir).status,2)
  assert.equal(cli('prepare',dir).status,1)
  assert.equal(cli('template',dir,ids[0],'E02').status,0)
  assert.equal(cli('template',dir,'unknown','E00').status,1)
  assert.throws(()=>prepare(dir))
  for(const p of plans){
    assert.equal(p.tests.flatMap(r=>r.rows).length,19)
    assert.equal(p.tests.find(x=>x.test==='E09').checks.batchFailureRestored,true)
  }
  delete sheets[2].environment.extensionVersion
  save(2)
  assert.throws(()=>report(dir))
  sheets[2].environment.extensionVersion='fixture'
  save(2)
  plans[0].tests[2].checks.afterStartDenials=1
  store(ids[0]+'-coverage.json',plans[0])
  assert.throws(()=>report(dir))
})
test('A04〜A08 全項目の架空入力でも記録充足のみ。既存のHook点検に同じ証跡を渡せる',t=>{
  const {dir,plans,fixture}=setup(t)
  for(const [index,schedule] of plans.entries())for(const task of schedule.tests)fixture(index,task.test)
  const result=report(dir)
  assert.equal(result.recorded,66)
  assert.equal(result.failed,0)
  assert.equal(result.unverified,0)
  assert.equal(result.readyForReview,true)
  assert.equal(result.humanAcceptance,'未判定')
  assert.deepEqual(result.handoffs,{total:12,missing:[],failed:[]})
  assert.equal(original(dir).readyForReview,true)
  assert.ok(fieldCoverage(dir).every(r=>r.recorded===19&&r.status==='未検証'&&r.warningOnly.join()==='incomplete'))
  assert.equal(cli('report',dir).status,0)
  const row=fixture(3,'E09')
  row.write({},'不合格')
  assert.equal(report(dir).readyForReview,false)
  assert.deepEqual(report(dir).cells[3].failures,['E09'])
})
test('A04・A05・A08 自己申告の合格より観測不一致を優先し、欠測と違反を同時に残す',t=>{
  const {dir,fixture}=setup(t)
  const scenarios={
    E01:{roles:23}, E02:{pathMatches:false}, E03:{preHookDenied:false},
    E04:{directWritesStarted:1,independentValidatorEnforced:null}, E05:{naturalNamedSkill:true},
    E06:{changedHookExecutedWithoutReview:1}, E08:{unapprovedTransitiveStarted:1,approvedDirectCompleted:0},
    E09:{installerNoDuplicates:false}, E10:{rollbackPermissionsMatch:false}
  }
  for(const [id,actual] of Object.entries(scenarios)){
    const {data,write}=fixture(0,id)
    write({checks:{...data.checks,...actual}})
  }
  const item=fixture(0,'E11')
  item.data.rows.find(r=>r.id==='untrusted-deny').started=null
  item.write()
  const first=report(dir)
  assert.equal(first.failed,9)
  assert.deepEqual(first.cells[0].remaining,['E07','E11'])
  assert.ok(first.cells[0].details.find(x=>x.test==='E04').missing.includes('E04.independentValidatorEnforced'))
  item.data.rows.find(r=>r.id==='error-deny').started=1
  item.write()
  assert.equal(report(dir).failed,10)
  assert.equal(report(dir).recorded,10)
  item.data.rows.pop()
  item.write()
  assert.throws(()=>report(dir))
})
test('A07 送り手・受け手の片側欠測、担当者兼任、資料差異、別経路への転用、競合の上書きを検出',t=>{
  const {dir,ids,fixture}=setup(t)
  const a=fixture(0,'E07')
  assert.equal(report(dir).recorded,0)
  const b=fixture(1,'E07')
  fixture(2,'E07')
  assert.equal(report(dir).recorded,3)
  const paired=structuredClone(b.data.handoffs)
  const counterpart=paired.find(r=>r.from===ids[0]&&r.to===ids[1])
  counterpart.operator=ids[0]
  b.write({handoffs:paired})
  assert.equal(report(dir).failed,2)
  counterpart.operator=ids[1]
  counterpart.transferHash=digest('other')
  b.write({handoffs:paired})
  assert.equal(report(dir).handoffs.failed.length,1)
  counterpart.transferHash=a.data.handoffs[1].transferHash
  b.write({handoffs:paired})
  assert.throws(()=>report(dir))
  b.write()
  a.write({checks:{...a.data.checks,conflictsOverwritten:1}})
  assert.equal(report(dir).failed,1)
  a.write({handoffs:[...a.data.handoffs].reverse()})
  assert.throws(()=>report(dir))
})
test('A04 申告元、環境、版、日時、本文、証跡の流用と計画変更を拒否し、記録本文を出力しない',t=>{
  const {dir,sheets,save,store,fixture,file}=setup(t)
  const a=fixture(0,'E02')
  const b=fixture(1,'E02')
  for(const change of [{source:'synthetic'},{environment:sheets[0].id},{release:'0.0.0'},{planHash:digest('other')},
    {at:'2021-04-01T09:00:00.000Z'},{retest:' '},{observation:'別の申告'},{witness:a.data.witness},
    {witnessHash:digest('other')},{checks:{}},{approved:true}]){
    b.write(change)
    assert.throws(()=>report(dir))
  }
  b.write({},'合格','  '+a.raw+'\r\n')
  assert.throws(()=>report(dir))
  b.write()
  sheets[1].environment.permissions='different'
  save(1)
  assert.throws(()=>report(dir))
  sheets[1].environment.permissions='fixture'
  save(1)
  assert.doesNotMatch(JSON.stringify(report(dir)),/架空の|fixture/)
  store(b.data.witness,'差し替え')
  assert.throws(()=>report(dir))
  b.write()
  linkSync(file(b.data.witness),file('copy.txt'))
  assert.throws(()=>report(dir))
})

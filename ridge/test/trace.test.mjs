import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { base } from '../src/distribution.mjs'
import { read } from '../src/policy.mjs'
import { labLedger, trace } from '../src/trace.mjs'

const ledger=read(join(base,'evidence/lab-trace.json'))
const office='office/examples/membership/'

test('A10 モデルを3回再実行して保存台帳を再生成し、11題の未達・引き継ぎを確認',()=>{
  const generated=execFileSync(process.execPath,['tools/lab-trace.mjs'],{cwd:base})
  assert.deepEqual(JSON.parse(generated),ledger)
  assert.equal(ledger.repeatCount,3)
  const audit=trace(base,ledger)
  assert.equal(audit.total,11)
  assert.equal(audit.coverage,1)
  assert.deepEqual(audit.open,[])
  assert.deepEqual(audit.scope,['model'])
  for(const row of ledger.entries){
    assert.equal(audit.byTest[row.test].humanAcceptance,'not-assessed')
    assert.equal(audit.byTest[row.test].independentReview,'not-assessed')
    for(const field of ['request','acceptance','designNote','decision','unverified','handoff']){
      assert.ok(row[field].trim(),row.test+' '+field)
    }
    assert.deepEqual(audit.byRequirement[row.requirement],[row.test])
    assert.deepEqual(audit.byStory[row.story],[row.test])
    assert.deepEqual(audit.byDesign[row.design],[row.test])
    assert.deepEqual(audit.byCriterion[row.criterion],[row.test])
    assert.deepEqual(audit.byEvidence['lab/evidence.json#/steps/'+row.step],[row.test])
  }
})

test('A07 会員番号の要件、実行関数、実構成の影響先、証跡、納品候補を逆引きする',()=>{
  const audit=trace(base,ledger)
  const [test]=audit.byArtifact[office+'impact.xlsx']
  assert.equal(test,'LAB-TC-02')
  assert.deepEqual(audit.byGroup.A02,['LAB-TC-01',test])
  assert.ok(audit.byProjectRequirement.R05.includes(test))
  assert.deepEqual(audit.byChange['lab/model.mjs#nextId'],[test])
  assert.deepEqual(audit.byRelated['lab/modern/Members.vue'],[test,'LAB-TC-07'])
  assert.deepEqual(audit.byRegression['LAB-02-A'],[test])
  assert.deepEqual(audit.byEvidence['lab/evidence.json#/steps/2'],[test])
  assert.deepEqual(audit.byTest[test].projectRequirements,['R02','R05'])
  assert.deepEqual(audit.byTest[test].artifacts.map(a=>a.file),
    ['impact.xlsx','impact.pdf','briefing.pptx'].map(f=>office+f))
  for(const path of Object.keys(audit.byArtifact))assert.deepEqual(audit.byArtifact[path],[test])
  assert.equal(audit.independentReview,'not-assessed')
  assert.equal(audit.humanAcceptance,'not-assessed')
})

test('A07 同じ版の別試験、別設計、別の関数、成果物の欠落、実機・承認への変更を拒否',()=>{
  for(const mutate of [
    (r,other)=>{r.criterion=other.criterion},
    (r,other)=>{r.design=other.design},
    (r,other)=>{r.story=other.story},
    (r,other)=>{r.requirement=other.requirement},
    (r,other)=>{r.evidence=other.evidence},
    (r,other)=>{r.changes=other.changes},
    r=>r.projectRequirements.pop(),
    r=>r.related.pop(),
    r=>r.artifacts.pop(),
    r=>{r.unverified=''},
    r=>{r.scope='live'},
    r=>{r.independentReview='passed'},
    r=>{r.humanAcceptance='approved'}
  ]){
    const candidate=structuredClone(ledger)
    mutate(candidate.entries[2],candidate.entries[3])
    assert.throws(()=>trace(base,candidate),/不一致 LAB-TC-02/)
  }
})

test('A10 行の欠番を報告し、分母のすり替え・重複・簡易形式への降格を拒否',()=>{
  const partial=structuredClone(ledger)
  const [row]=partial.entries.splice(2,1)
  const audit=trace(base,partial)
  assert.deepEqual(audit.missing,['LAB-REQ-02'])
  assert.equal(audit.coverage,10/11)
  partial.requirements.splice(2,1)
  assert.throws(()=>trace(base,partial),/要件一覧/)
  assert.throws(()=>trace(base,{...ledger,entries:[...ledger.entries,row]}),/試験ID重複/)
  assert.throws(()=>trace(base,{requirements:ledger.requirements,entries:ledger.entries}),/要件一覧/)
})

// Copy only the ledger's references. The inspection must not execute the copy.
function replica(t){
  const dir=mkdtempDisposableSync(join(tmpdir(),'追跡 試験-'))
  t.after(()=>dir.remove())
  const refs=[ledger.catalog,...ledger.references,...ledger.entries.flatMap(r=>
    [r.evidence,...r.changes,...r.related,...r.artifacts])]
  for(const file of new Set(refs.map(ref=>ref.file))){
    const dest=join(dir.path,file)
    mkdirSync(dirname(dest),{recursive:true})
    copyFileSync(join(base,file),dest)
  }
  assert.deepEqual(labLedger(dir.path),ledger)
  return dir.path
}

test('A07 保存証跡の件数改変、測定漏れ、旧入力の流用を検出',t=>{
  const dir=replica(t)
  const file=join(dir,'lab/evidence.json')
  const original=read(file)
  const changed=structuredClone(original)
  changed.steps[2].checked.counts.ready=5
  writeFileSync(file,JSON.stringify(changed))
  assert.throws(()=>labLedger(dir),/観測結果の不一致 LAB-TC-02 counts/)
  const incomplete=structuredClone(original)
  incomplete.timings[0].indexMs.pop()
  writeFileSync(file,JSON.stringify(incomplete))
  assert.throws(()=>labLedger(dir),/測定記録/)
  writeFileSync(file,JSON.stringify(original))
  writeFileSync(join(dir,'lab/legacy/members.csv'),'changed')
  assert.throws(()=>labLedger(dir),/モデル入力/)
})

test('A07 影響調査表・PDF・説明資料を個別に差し替えると出力記録との不一致を検出',t=>{
  const dir=replica(t)
  for(const {file} of ledger.entries[2].artifacts){
    writeFileSync(join(dir,file),'other version')
    assert.throws(()=>labLedger(dir),/成果物と出力記録の版不一致/)
    copyFileSync(join(base,file),join(dir,file))
  }
})

test('A07 作成指示だけを改訂した場合、未改訂の成果物で台帳を発行しない',t=>{
  const dir=replica(t)
  for(const name of ['impact','briefing']){
    const path=join(dir,'office',name+'.json')
    const data=read(path)
    if(name==='impact')data.changes.D17.value='改訂後'
    else data.slide2_8='改訂後'
    writeFileSync(path,JSON.stringify(data))
    assert.throws(()=>labLedger(dir),/納品候補と作成指示/)
    copyFileSync(join(base,'office',name+'.json'),path)
  }
})

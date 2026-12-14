import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {story} from '../src/story.mjs'
import {compact} from '../src/continuity.mjs'
import {templateBasis} from '../relay/basis.mjs'

function fixture(t){
  const area=mkdtempDisposableSync(join(tmpdir(),'再確認-'))
  t.after(()=>area.remove())
  const dir=join(area.path,'sample')
  cpSync(join(base,'examples/story'),dir,{recursive:true})
  const history=read(join(dir,'history.json'))
  history.revisions.length=1
  const entry=history.revisions[0]
  const last=entry.ledger.attempts.at(-1)
  const memo=()=>compact(dir,history)
  const report=()=>story(dir,entry.ledger)
  function edit(ref,change){
    const path=join(dir,ref.file)
    const data=read(path)
    change(data)
    const bytes=Buffer.from(JSON.stringify(data))
    writeFileSync(path,bytes)
    ref.sha256=digest(bytes)
  }
  return {entry,last,memo,report,edit}
}

function checkReview(f,status,ids){
  const report=f.report(),memo=f.memo(),basis=templateBasis(memo)
  assert.equal(report.stages.independentReview,status)
  assert.equal(memo.review.status,status)
  assert.equal(basis.independentReview,status)
  for(const row of [report.history.at(-1),memo.review]){
    if(ids.length)assert.deepEqual(row.unrechecked?.toSorted(),ids)
    else assert.equal(Object.hasOwn(row,'unrechecked'),false)
  }
  return basis.outstanding
}

test('A07 試験が合格しても独立レビューの再確認から漏れたTC-02を引き継ぐ',t=>{
  const f=fixture(t)
  assert.deepEqual(checkReview(f,'recorded',[]),[])
  f.edit(f.last.review,r=>{r.rechecked=r.rechecked.filter(id=>id!=='TC-02')})
  const rows=checkReview(f,'recheck-required',['TC-02'])
  assert.deepEqual(rows.map(r=>r.test),['TC-02'])
  assert.equal(rows[0].outcome,'passed')
  assert.equal(rows[0].recheckRequired,true)
  f.edit(f.last.review,r=>r.rechecked.push('TC-02'))
  assert.deepEqual(checkReview(f,'recorded',[]),[])
})

test('A07 現行差分の独立レビューがないときは未実施のまま前回の両指摘を保持する',t=>{
  const f=fixture(t)
  f.last.review=null
  const ids=['TC-01','TC-02']
  const rows=checkReview(f,'pending',ids)
  assert.deepEqual(rows.map(r=>r.test).sort(),ids)
  assert.ok(rows.every(r=>r.recheckRequired===true))
})

test('A07 試験未実施とレビュー再確認漏れが混在しても該当行だけに再確認を求める',t=>{
  const f=fixture(t)
  f.edit(f.last.review,r=>{r.rechecked=['TC-01']})
  f.edit(f.last.results,r=>Object.assign(r.results.find(x=>x.test==='TC-01'),{outcome:'pending',observed:null}))
  const rows=checkReview(f,'recheck-required',['TC-02'])
  assert.deepEqual(rows.map(r=>r.test).sort(),['TC-01','TC-02'])
  assert.equal(Object.hasOwn(rows.find(r=>r.test==='TC-01'),'recheckRequired'),false)
  assert.equal(rows.find(r=>r.test==='TC-02').recheckRequired,true)
})

for(const [key,select] of [
  ['issue',entry=>entry.questions[0]],
  ['owner',entry=>entry.questions[0]],
  ['reason',entry=>entry],
  ['next',entry=>entry.ledger.handoff],
  ['expected',entry=>entry.ledger.handoff]
]){
  test('A07 ゼロ幅文字だけの引き継ぎ欄を拒否する '+key,t=>{
    const {entry,memo}=fixture(t)
    assert.doesNotThrow(memo)
    select(entry)[key]='\u200b'
    assert.throws(memo)
  })
}

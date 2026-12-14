import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdirSync,mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {checkpoint,revisionId} from '../src/continuity.mjs'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {storyRevision} from '../src/story.mjs'
import {acceptance} from '../relay/basis.mjs'
import {review} from '../relay/review.mjs'

function save(path,data){
  const text=JSON.stringify(data,null,2)+'\n'
  writeFileSync(path,text)
  return digest(text)
}

// Keep the same patch and TC-04. Only the live acceptance criterion changes.
function revise(dir,rechecked){
  const log=join(dir,'history.json'),history=read(log)
  const prior=history.revisions.at(-1),entry=structuredClone(prior)
  entry.prior=revisionId(prior)
  entry.reason='実帳票試験の読取条件を明確化'
  const {plan,design,attempts}=entry.ledger
  const expected='実帳票で12桁の番号を折返しなく読める'
  plan.tests.find(t=>t.test==='TC-05').expected=expected
  const {change,results}=attempts.at(-1)
  const revision=storyRevision(plan,design,null,change,null)
  const proof=(file,body)=>({file,sha256:save(join(dir,file),{...body,revision})})
  entry.ledger.attempts=[{change,correction:null,
    results:proof('tests-6.json',read(join(dir,results.file))),
    review:rechecked===null?null:proof('review-6.json',{reviewer:'review-3',findings:[],rechecked,
      summary:rechecked.length?'9桁の要確認表示を再確認':'読取条件のみ確認'})}]
  entry.ledger.handoff={revision,risks:'実帳票未確認',next:'実帳票の表示を照合する',expected}
  history.revisions.push(entry)
  save(log,history)
  return log
}

for(const [rechecked,status] of [[null,'pending'],[[],'recheck-required'],[['TC-04'],'recorded']]){
  test('A07 第4仕様版で前版のTC-04の独立再確認をQAに引き継ぐ '+status,()=>{
    using area=mkdtempDisposableSync(join(tmpdir(),'訂正引継ぎ-'))
    const dir=join(area.path,'案件'),folder=join(area.path,'草案')
    const snapshot=join(area.path,'checkpoint.json'),spec=join(area.path,'spec.json')
    cpSync(join(base,'examples/story'),dir,{recursive:true})
    mkdirSync(folder)
    const log=revise(dir,rechecked)
    const {sha256}=checkpoint(dir,log,snapshot),memo=read(snapshot)
    const open=status!=='recorded'
    assert.deepEqual(memo.decisions[2].unrechecked,['TC-04'])
    assert.deepEqual(memo.review.unrechecked??[],open?['TC-04']:[])
    assert.equal(memo.review.status,status)
    assert.doesNotMatch(memo.blockers.join(),/再確認対象の不一致/)

    const assignment=read(join(base,'relay/examples/spec.json'))
    save(spec,{...assignment,checkpoint:sha256,senders:['qa'],actors:{qa:'quality-1','human-acceptance':'owner-1'}})
    const run=command=>review(command,dir,log,snapshot,sha256,spec,folder)
    const draft=run('template').packets[acceptance],rows=draft.basis.outstanding
    assert.equal(draft.basis.independentReview,status)
    assert.deepEqual(rows.map(r=>r.test),open?['TC-04','TC-05']:['TC-05'])
    if(open){
      assert.equal(rows[0].outcome,'passed')
      assert.equal(rows[0].recheckRequired,true)
      rows[0].step='独立確認者が9桁の入力で要確認と表示されることを再確認する'
    }
    assert.equal(rows.at(-1).recheckRequired,undefined)
    rows.at(-1).step='実帳票で12桁の表示と折返しの有無を確認する'
    draft.sections={
      unmet:(open?'TC-04は合格後の独立再確認が未了。':'')+'TC-05は実帳票未確認',
      evidence:'tests-6.json の合成試験4件が期待値と一致',
      risk:'番号の折返しが未確認',
      retest:(open?'9桁入力の要確認表示と':'')+'実帳票の折返しを照合する'}
    const file=join(folder,acceptance)
    save(file,draft)
    assert.deepEqual(run('preflight').findings,[])
    assert.doesNotThrow(()=>run('record'))
    if(open){
      rows.shift()
      draft.sections.unmet='TC-05は実帳票未確認'
      save(file,draft)
      assert.equal(run('preflight').status,'hold')
      assert.throws(()=>run('record'))
    }
  })
}

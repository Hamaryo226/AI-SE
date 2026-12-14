import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { base } from '../src/distribution.mjs'
import { keyFingerprint } from '../src/approval.mjs'
import { digest, read } from '../src/policy.mjs'
import { story } from '../src/story.mjs'

const example=join(base,'examples/story')
const sample=()=>read(join(example,'story.json'))
function fixture(t){
  const temp=mkdtempDisposableSync(join(tmpdir(),'ストーリー 検証-'))
  t.after(()=>temp.remove())
  const dir=join(temp.path,'案件')
  cpSync(example,dir,{recursive:true})
  const ledger=sample()
  function edit(ref,mutate){
    const file=join(dir,ref.file)
    const data=read(file)
    mutate(data)
    writeFileSync(file,JSON.stringify(data))
    ref.sha256=digest(readFileSync(file))
  }
  return {dir,ledger,edit,registry:join(temp.path,'authority.json')}
}

test('A10 合成例の手戻り、再試験と逆引き。署名がないため人間に戻す',()=>{
  const report=story(example,sample())
  assert.equal(report.decision,'hold')
  assert.deepEqual(report.blockers,['人間の署名が必要'])
  assert.equal(report.stages.corrections,1)
  const [old,current]=report.history
  assert.deepEqual(old.failed,['TC-01','TC-02'])
  assert.deepEqual(current.failed,[])
  assert.deepEqual(current.links.byChange['v2.diff'],old.failed)
  assert.deepEqual(current.links.byRequirement['REQ-02'],old.failed)
  assert.deepEqual(current.links.scope,['model'])
  assert.equal(report.stages.tests,'passed')
  assert.equal(report.humanAcceptance,'pending')
  assert.equal(report.startNextSprint,false)
})

test('A01 A07 一時鍵で申請全体と案件規約を照合。設計申請が一致しても受入・次Sprintは進めない',t=>{
  const {dir,ledger,registry}=fixture(t)
  const {request,policyHash}=story(dir,ledger)
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const pem=publicKey.export({type:'spki',format:'pem'})
  const receipt={approver:'demo-only',at:new Date(Date.now()-60000).toISOString(),expires:new Date(Date.now()+60000).toISOString()}
  const message=['ai-se/v1',digest(JSON.stringify(request)),receipt.approver,receipt.at,receipt.expires]
  receipt.signature=sign(null,Buffer.from(JSON.stringify(message)),privateKey).toString('base64')
  writeFileSync(registry,JSON.stringify({format:'ai-se/approvers/v1',root:dir,project:'sample',policyHash,
    grants:[{approver:receipt.approver,keyHash:keyFingerprint(pem),active:true,operations:['design']}]}))
  assert.equal(story(dir,ledger,receipt,pem).decision,'hold')
  const run=()=>story(dir,ledger,receipt,pem,registry)
  const report=run()
  assert.equal(report.decision,'handoff')
  assert.equal(report.humanAcceptance,'pending')
  assert.equal(report.startNextSprint,false)
  ledger.handoff.next+='。'
  assert.equal(run().approval.decision,'deny')
  ledger.handoff=sample().handoff
  const policies=join(dir,'.ai-se/policies')
  mkdirSync(policies,{recursive:true})
  writeFileSync(join(policies,'organization.json'),JSON.stringify({parallel:'off'}))
  assert.equal(run().parallel,'off')
  assert.equal(run().approval.decision,'deny')
  writeFileSync(join(policies,'customer.json'),JSON.stringify({parallel:'active'}))
  assert.match(run().blockers.join(),/規約競合/)
})

test('A07 自己レビュー、指摘の再確認漏れ、未解決、試験欠測・不合格を検出',t=>{
  for(const [key,change,reason] of [
    ['review',r=>{r.reviewer='dev-1'},/自己レビュー/],
    ['review',r=>r.rechecked.pop(),/再確認不足/],
    ['review',r=>r.findings.push('TC-01'),/要修正/],
    ['results',r=>r.results.pop(),/未検証 TC-02/],
    ['results',r=>Object.assign(r.results[1],{outcome:'pending',observed:null}),/未検証 TC-02/],
    ['results',r=>Object.assign(r.results[1],{outcome:'failed',observed:'12340000'}),/要修正/]
  ]){
    const {dir,ledger,edit}=fixture(t)
    edit(ledger.attempts[1][key],change)
    assert.match(story(dir,ledger).blockers.join(),reason)
  }
})

test('A07 試験の重複、誤った合格、旧版差し替え、対象外の差分、承認の自己申告を拒否',t=>{
  for(const [key,change] of [
    ['results',r=>r.results.push(r.results[0])],
    ['results',r=>{r.results[0].observed='1234'}],
    ['review',r=>{r.revision='old'}]
  ]){
    const {dir,ledger,edit}=fixture(t)
    edit(ledger.attempts[1][key],change)
    assert.throws(()=>story(dir,ledger),/重複|期待値|対象版/)
  }
  for(const mutate of [
    l=>{l.attempts[1].results=l.attempts[0].results},
    l=>{l.attempts[1].review=l.attempts[0].review},
    l=>{l.handoff.revision='old'},
    l=>{l.plan.owners[0].path='other.mjs'},
    l=>{l.attempts[1].change.sha256='0'.repeat(64)},
    l=>{l.humanAcceptance='approved'},
    l=>{l.plan.tests[1].scope='live'}
  ]){
    const ledger=sample()
    mutate(ledger)
    assert.throws(()=>story(example,ledger))
  }
})

test('A01 A07 設計前の計画、同一パスの競合、仕様矛盾、未修正の差し戻しを記録',()=>{
  const ledger=sample()
  ledger.handoff=null
  ledger.attempts.pop()
  assert.match(story(example,ledger).blockers.join(),/要修正/)
  ledger.attempts=[]
  ledger.design=null
  ledger.plan.owners.push({path:'SRC/member.mjs',owner:'dev-2'})
  ledger.conflicts.push('帳票桁数未合意')
  const report=story(example,ledger)
  assert.equal(report.stages.design,'pending')
  assert.match(report.blockers.join(),/人間に照会.*所有権競合.*設計未作成.*実装差分未記録/)
})

function inspectPatch(t){
  const {dir,ledger}=fixture(t)
  const change={file:'candidate.diff'}
  ledger.attempts=[{change,review:null,results:null,correction:null}]
  ledger.handoff=null
  return body=>{
    const patch='--- a/src/member.mjs\n+++ b/src/member.mjs\n'+body
    writeFileSync(join(dir,change.file),patch)
    change.sha256=digest(patch)
    return story(dir,ledger)
  }
}

test('A07 字下げ、長い記号、diff3、文脈行に残った競合を保留し、削除済みの記号は許容',t=>{
  const inspect=inspectPatch(t)
  for(const marker of ['<<<<<<< HEAD','<<<<<<<< HEAD','  <<<<<<< HEAD','\t>>>>>>>>\tbranch',
    '   ==========','||||||| base','\u3000<<<<<<<<<','>>>>>>>branch']){
    for(const patch of ['@@ -1 +1 @@\n-old\n+'+marker+'\n',
      '@@ -1,2 +1,2 @@\n '+marker+'\n-old\n+new\n']){
      assert.match(inspect(patch).blockers.join(),/競合記号/,marker)
    }
  }
  assert.doesNotMatch(inspect('@@ -1 +1 @@\n-<<<<<<< HEAD\n+resolved\n').blockers.join(),/競合記号/)
})

test('A07 削除・追加の同文、隣接区間で相殺した変更、重なり、不整合な行位置を拒否',t=>{
  const inspect=inspectPatch(t)
  for(const patch of [
    '@@ -1 +1 @@\n-same\n+same\n',
    '@@ -1,3 +1,3 @@\n a\n-same\n+same\n b\n',
    '@@ -1,2 +1,2 @@\n-same\n same\n+same\n',
    '@@ -1 +0,0 @@\n-same\n@@ -1,0 +1 @@\n+same\n',
    '@@ -1 +1 @@\n-a\n+b\n@@ -1 +1 @@\n-b\n+a\n',
    '@@ -1 +2 @@\n-a\n+b\n',
    '@@ -0,0 +0,0 @@\n',
    '@@ -1 +1 @@\n-a\n+b\u0000\n',
    '@@ -1 +1 @@\n-a\n+b\r<<<<<<< HEAD\n'
  ])assert.throws(()=>inspect(patch),/差分|変更行/,patch)
  for(const patch of [
    '@@ -0,0 +1 @@\n+new\n',
    '@@ -1 +0,0 @@\n-old\n',
    '@@ -1,2 +1,2 @@\n-a\n-b\n+b\n+a\n',
    '@@ -1 +1,2 @@\r\n same\r\n+new\r\n@@ -4 +5 @@\r\n-x\r\n+y\r\n'
  ])assert.equal(inspect(patch).history.length,1)
})

test('A01 旧・新の表示を再実行し、規約切替後に自社の申請指紋と判定へ戻る',async()=>{
  const {replay}=await import('../tools/story-replay.mjs')
  const report=replay()
  assert.deepEqual(report,read(join(base,'evidence/runtime-v15/story-replay.json')))
  assert.deepEqual(report.trials.map(r=>r.observations.map(o=>o.outcome)),[['failed','failed'],['passed','passed']])
  assert.deepEqual(report.policyTrials.map(r=>r.parallel),['needed','off','needed','needed'])
})

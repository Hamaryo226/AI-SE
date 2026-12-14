// Build only the known synthetic history. No input from a workspace is executed.
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {compact,revisionId} from '../src/continuity.mjs'
import {storyRevision} from '../src/story.mjs'
import {read,digest} from '../src/policy.mjs'
const root=join(base,'examples/story')
const json=value=>JSON.stringify(value,null,2)+'\n'
const display=[
  raw => String(Number(raw)),
  raw => raw.length===8 ? raw.padStart(12,'0') : raw,
  raw => /^\d+$/.test(raw) ? raw.padStart(12,'0') : '要確認',
  raw => /^\d{8,12}$/.test(raw) ? raw.padStart(12,'0') : '要確認',
  raw => /^(?:\d{8}|\d{12})$/.test(raw) ? raw.padStart(12,'0') : '要確認'
]
const input=['00001234','000012340000','00012a34','000001234']
const pending='実帳票の読取と折返しなしを確認'
const line=fn=>'export const displayId = '+fn
const source=line('raw => raw')+'\n'
const patch=i=>'--- a/src/member.mjs\n+++ b/src/member.mjs\n@@ -1 +1 @@\n-'+source+'+'+line(display[i])+'\n'
const observe=(tests,i)=>tests.map(({test,scope,expected},k)=>{
  const observed=scope==='live'?null:display[i](input[k])
  return {test,observed,outcome:observed===null?'pending':observed===expected?'passed':'failed'}
})
export function sample(){
  const files=new Map()
  function ref(file,body){
    files.set(file,body)
    return {file,sha256:digest(body)}
  }
  const path='src/member.mjs'
  const history={format:'ai-se/history/v1',sources:[{path,sha256:ref(path,source).sha256}],revisions:[]}
  const first=read(join(root,'story.json'))
  const append=(ledger,reason,questions)=>{
    const last=history.revisions.at(-1)
    history.revisions.push({prior:last?revisionId(last):null,reason,questions,ledger})
  }
  append(first,'先頭ゼロ消失を修正し、帳票用の試算に限定する',[
    {id:'Q-01',issue:'実帳票の幅と折返しを確認できていない',owner:'doc-1'}])
  for(const [i,a] of first.attempts.entries()){
    assert.equal(readFileSync(join(root,a.change.file),'utf8'),patch(i))
    assert.deepEqual(read(join(root,a.results.file)).results,observe(first.plan.tests,i))
  }
  const extra=(k,expected='要確認')=>({...first.plan.tests[1],test:'TC-0'+k,criterion:'AC-0'+k,expected})
  const second=structuredClone(first)
  second.plan.request='帳票番号は半角数字だけを表示対象とし、文字混在時は要確認'
  second.plan.tests.push(extra(3))
  second.design.change='半角数字以外を含むときは要確認。旧8桁は左ゼロ埋め、既存12桁は維持'
  second.attempts=[]
  function attempt(ledger,i,correction,review){
    const change=ref('v'+(i+1)+'.diff',patch(i))
    const last=ledger.attempts.at(-1)
    const prior=last?digest(JSON.stringify([ledger.handoff.revision,last.review,last.results])):null
    const revision=storyRevision(ledger.plan,ledger.design,prior,change,correction)
    const results=ref('tests-'+(i+1)+'.json',json({revision,results:observe(ledger.plan.tests,i)}))
    const proof=review?ref('review-'+(i+1)+'.json',json({revision,reviewer:'qa-2',...review,rechecked:[]})):null
    ledger.attempts.push({change,correction,review:proof,results})
    ledger.handoff={revision,risks:'表示用途のみ。実帳票未確認',next:'v3.diffを読み、英字混在の扱いを確認する',expected:'00012a34 は要確認'}
  }
  attempt(second,2,null,{summary:'英字混在は要確認。指定外の長さは仕様確認待ち',findings:[]})
  append(second,'英字を含む番号を表示しないよう訂正',[
    {id:'Q-02',issue:'要確認時の帳票再発行手順は業務責任者に照会が必要',owner:'ba-1'}])
  const third=structuredClone(second)
  third.plan.request='半角数字8桁だけ左ゼロ埋め。半角数字12桁は維持。他は要確認'
  third.plan.tests.push(extra(4),{...extra(5,pending),scope:'live'})
  third.design.change='半角数字8桁または12桁に完全一致する場合だけ表示用に変換'
  third.design.rationale='桁不足を正常な会員番号に見せないため。表示用の処理で採番しない'
  third.attempts=[]
  attempt(third,3,null,{summary:'9桁の異常値も埋めるため要修正',findings:['TC-04']})
  attempt(third,4,'連続した桁数の指定をやめて8桁と12桁に限定',null)
  third.handoff={revision:third.handoff.revision,risks:'TC-05の実帳票と修正後の独立レビューは未実施',
    next:'v5.diffを読み、TC-04の9桁入力を確認する',expected:'000001234 は要確認。先頭ゼロを補わない'}
  append(third,'9〜11桁を表示対象外と明記し、実帳票を必須試験に追加',[])
  files.set('history.json',json(history))
  return {files,history}
}
export function replay(){return replayFor()}
export function replayV12(){return replayFor('0.12.0')}
function replayFor(historicalRelease){
  const {files,history}=sample()
  for(const [name,body] of files)assert.equal(readFileSync(join(root,name),'utf8'),body,name)
  const versions=history.revisions.map((_,i)=>{
    const part={...history,revisions:history.revisions.slice(0,i+1)}
    const memo=compact(root,part)
    // Reconstruct the historical fixture digest only, never issue a backdated checkpoint.
    if(historicalRelease)memo.release=historicalRelease
    return {version:memo.version,head:memo.head,revision:memo.revision,historyBytes:Buffer.byteLength(json(part)),
      memoBytes:Buffer.byteLength(json(memo)),sha256:digest(json(memo)),unapplied:memo.unapplied.file,
      tests:memo.results.map(r=>[r.test,r.outcome]),review:memo.review.status,open:memo.questions.map(q=>q.id)}
  })
  return {scope:'合成履歴。既知の表示関数を再計算。実帳票と人間の受入は未実施。',versions,
    humanAcceptance:'pending',startNextSprint:false}
}
if(import.meta.main)console.log(json(replay()).trimEnd())

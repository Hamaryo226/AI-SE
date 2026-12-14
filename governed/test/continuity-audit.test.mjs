import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {compact,revisionId} from '../src/continuity.mjs'
import {base} from '../src/distribution.mjs'
import {inspect,original,prepare,slots} from '../src/parallel-work.mjs'
import {digest,read} from '../src/policy.mjs'
import {story,verifyTargets} from '../src/story.mjs'

function temporary(t){
  const dir=mkdtempDisposableSync(join(tmpdir(),'ai-se-audit-'))
  t.after(()=>dir.remove())
  return dir.path
}

test('A07 離れた区間で同じ行を移す差分は基準全体との照合で実際の移動と相殺を区別',()=>{
  const patch=Buffer.from('--- a/list\n+++ b/list\n@@ -1 +0,0 @@\n-x\n@@ -3,0 +3 @@\n+x\n')
  const verify=lines=>verifyTargets(patch,[{path:'list'}],[],new Map([['list',lines]]))
  assert.doesNotThrow(()=>verify(['x','y','x']))
  assert.throws(()=>verify(['x','x','x']),/変更|差分/)
})

test('A07 差分の範囲外に残る競合記号は基準の指紋を更新しても拒否',t=>{
  const root=join(temporary(t),'project')
  cpSync(join(base,'examples/story'),root,{recursive:true})
  const history=read(join(root,'history.json'))
  const ref=history.sources[0]
  const file=join(root,ref.path)
  const body=readFileSync(file,'utf8')+'  <<<<<<< unresolved\n'
  writeFileSync(file,body)
  ref.sha256=digest(body)
  assert.throws(()=>compact(root,history),/競合/)
})

test('A07 旧仕様の指摘再確認漏れを現行仕様のレビュー結果と分けて引き継ぐ',t=>{
  const root=join(temporary(t),'project')
  cpSync(join(base,'examples/story'),root,{recursive:true})
  const history=read(join(root,'history.json'))
  const first=history.revisions[0].ledger
  const ref=first.attempts.at(-1).review
  const file=join(root,ref.file)
  const review=JSON.stringify({...read(file),rechecked:[]})
  writeFileSync(file,review)
  ref.sha256=digest(review)
  for(let i=1;i<history.revisions.length;i++)history.revisions[i].prior=revisionId(history.revisions[i-1])
  assert.match(story(root,first).blockers.join(),/再確認不足/)
  const memo=compact(root,history)
  assert.match(memo.decisions[0].blockers.join(),/再確認不足/)
  assert.doesNotMatch(memo.blockers.join(),/再確認不足/)
  assert.match(memo.blockers.join(),/旧仕様からの未再確認 TC-01,TC-02/)
  assert.deepEqual(memo.review.unrechecked.toSorted(),['TC-01','TC-02','TC-04'])
  assert.equal(memo.review.status,'pending')
})

test('A07 両担当の提案と提出時の指紋を一緒に入れ替えても担当枠の不一致を検出',t=>{
  const root=temporary(t)
  for(const [file,data] of Object.entries(original))writeFileSync(join(root,file),data,{flag:'wx'})
  const offers=['backend','frontend'].map(worker=>prepare(root,worker))
  offers.forEach((body,i)=>writeFileSync(join(root,slots[i]),body,{flag:'wx'}))
  const result=inspect(root,offers.map(digest))
  assert.deepEqual(result.blocked,['OWNERSHIP'])
  assert.equal(result.candidate,null)
  assert.equal(result.request,null)
  assert.deepEqual(result.current,original)
})

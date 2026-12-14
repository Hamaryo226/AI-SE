import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {createCandidate} from '../src/factory.mjs'
import {revise,verifyRevision} from '../src/revision.mjs'
import {versionOf,versionReview} from '../src/skill-version.mjs'
import {bundleHash,skillFiles} from '../src/skill-review.mjs'
import {factoryChecks} from '../tools/factory-checks.mjs'

const inventory=read(join(base,'test/bundles.json'))
const history=read(join(base,'evidence/revisions.json'))
function temp(t){
  const dir=fs.mkdtempDisposableSync(join(tmpdir(),'版識別-'))
  t.after(()=>dir.remove())
  return dir.path
}
function assertLabel(name,items){
  const version=versionOf(items.get('SKILL.md').toString())
  assert.ok(version,'版表示なし')
  const past=history.prior[name]
  if(bundleHash(items)!==past.bundle)assert.notEqual(version,past.version,'版表示を再利用')
}
test('H01 統合版の全15本で版表示と原本からの差分を再検査',()=>{
  assert.equal(digest(fs.readFileSync(join(base,'evidence/revisions.json'))),
    '24b53873b21bb7fa34a7249a1492af6d6e61a077c2147c9a68f3e0dc1744d154')
  assert.deepEqual(Object.keys(inventory).sort(),Object.keys(history.prior).sort())
  const changes=[]
  for(const [name,hash] of Object.entries(inventory)){
    const items=skillFiles(join(base,'skills',name))
    assertLabel(name,items)
    assert.equal(bundleHash(items),hash)
    if(history.prior[name].bundle===hash)continue
    const change=history.changes['skills/'+name+'/SKILL.md']
    assert.ok(change.votes.length===2&&change.votes.every(v=>v.ok))
    const body=items.get('SKILL.md').toString()
    assert.equal(digest(body),change.after)
    assert.equal(hash,change.proposal)
    assert.equal(versionOf(body),'0.16.10')
    const old=name==='ai-se-migration'?'移行後の連携を追記した未採用案':'0.16.2 追試用 審査候補'
    const original=body.replace('0.16.10 審査候補（2026年12月14日改訂）',old)
    assert.equal(digest(original),change.before)
    items.set('SKILL.md',Buffer.from(original))
    assert.equal(bundleHash(items),change.original)
    assert.equal(change.original,history.prior[name].bundle)
    changes.push(name)
  }
  assert.deepEqual(changes.sort(),['ai-se-migration','ai-se-skill-factory'])
})
test('H01 本文の版表示を省いた変更と、同じ版での参照資料の差し替えを検出',()=>{
  const name='ai-se-impact',items=skillFiles(join(base,'skills',name))
  assertLabel(name,items)
  items.set('references/paths.md',Buffer.from('別の参照手順'))
  assert.throws(()=>assertLabel(name,items),/版表示を再利用/)
  items.set('SKILL.md',Buffer.from('版なし'))
  assert.throws(()=>assertLabel(name,items),/版表示なし/)
})
test('H01 新規候補の表示は同一本文で再現し、入力手順の変更で変わる',t=>{
  const spec=read(join(base,'examples/candidate.json'))
  const draft=createCandidate(spec,temp(t))
  const again=createCandidate(spec,temp(t))
  const changed=createCandidate({...spec,inputs:spec.inputs+'と適用年月'},temp(t))
  assert.match(draft.version,/^0\.0\.0-draft\.[a-f0-9]{20}$/)
  assert.equal(draft.version,again.version)
  assert.equal(draft.sha256,again.sha256)
  assert.notEqual(draft.version,changed.version)
  assert.equal(versionOf(fs.readFileSync(join(draft.folder,'SKILL.md'),'utf8')),draft.version)
})
test('H01 参照資料だけの変更でも版更新が必要。版を変えても未承認',t=>{
  const spec=read(join(base,'examples/pagination.json'))
  const dir=temp(t),draft=revise(spec,dir)
  assert.equal(draft.versionReview.needsNewLabel,true)
  assert.deepEqual(verifyRevision(spec,dir).versionReview,draft.versionReview)
  spec.edits.push({before:'0.16.7 審査候補',after:'0.16.12 審査候補'})
  const changed=revise(spec,temp(t))
  assert.deepEqual(changed.versionReview,{previous:'0.16.7',candidate:'0.16.12',
    needsNewLabel:false,publicationApproved:false})
  assert.equal(versionReview('','').needsNewLabel,true)
})
test('X01〜X52 作成支援ツールの固定した合成入力を現在の実装で再実行',()=>{
  const actual=factoryChecks()
  assert.deepEqual(actual,read(join(base,'evidence/factory-checks.json')))
  assert.ok(actual.length===52&&actual.every(r=>r.ok))
})

test('H01 審査記録のv0.16.9互換性を本文改訂・資料改訂の両方で保持',t=>{
  for(const [name,hash] of [
    ['revision','ad6778ea2a2f5237314d41542252fbcb83e3d437d81dff78f3ea82fef5c8174b'],
    ['pagination','12b899778cbfaba91e25584bbabee7d7cbd46da639db693aa936da5bb5de26ef']
  ]){
    const spec=read(join(base,'examples',name+'.json'))
    const dir=temp(t),draft=revise(spec,dir)
    assert.equal(digest(fs.readFileSync(join(draft.folder,'../review.json'))),hash)
    assert.equal(verifyRevision(spec,dir).versionReview.needsNewLabel,true)
  }
})
test('H01 前回の版番号に別の手順を割り当てた案も要更新にする',t=>{
  const name='ai-se-skill-factory',dir=temp(t)
  const spec=read(join(base,'examples/revision.json'))
  const before=skillFiles(join(base,'skills',name))
  Object.assign(spec,{name,baseHash:digest(before.get('SKILL.md')),baseBundleHash:bundleHash(before),
    edits:[{before:'0.16.10 審査候補（2026年12月14日改訂）',after:'0.16.2 追試用 審査候補'},
      {before:'## 適用を決める',after:'## 適用範囲を決める'}]})
  const draft=revise(spec,dir)
  assert.notEqual(draft.bundles.candidate,history.prior[name].bundle)
  assert.equal(draft.versionReview.needsNewLabel,true)
  assert.deepEqual(verifyRevision(spec,dir).versionReview,draft.versionReview)
})

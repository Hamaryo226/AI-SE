import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {createCandidate} from '../src/factory.mjs'
import {edit,revise,verifyRevision} from '../src/revision.mjs'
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
function assertLabel(items,past){
  const version=versionOf(items.get('SKILL.md').toString())
  assert.ok(version,'版表示なし')
  if(bundleHash(items)!==past.bundle)assert.notEqual(version,past.version,'版表示を再利用')
  return version
}
test('H01 全15本の版表示を確認し、v0.16.10の2件とv0.16.19・v0.16.25の改訂を区別',()=>{
  assert.equal(digest(fs.readFileSync(join(base,'evidence/revisions.json'))),
    '24b53873b21bb7fa34a7249a1492af6d6e61a077c2147c9a68f3e0dc1744d154')
  assert.deepEqual(Object.keys(inventory).sort(),Object.keys(history.prior).sort())
  const changes=[]
  for(const [name,hash] of Object.entries(inventory)){
    const items=skillFiles(join(base,'skills',name))
    const version=assertLabel(items,history.prior[name])
    assert.equal(bundleHash(items),hash)
    if(name==='ai-se-impact'){
      assert.equal(version,'0.16.19')
      assert.notEqual(hash,history.prior[name].bundle)
      continue
    }
    if(history.prior[name].bundle===hash)continue
    const change=history.changes['skills/'+name+'/SKILL.md']
    assert.ok(change.votes.length===2&&change.votes.every(v=>v.ok))
    const body=items.get('SKILL.md').toString()
    if(name==='ai-se-migration'){
      assert.equal(version,'0.16.25')
      const prior=fs.readFileSync(join(base,'evidence/quay/inputs/current.md'))
      const req=read(join(base,'evidence/quay/final/request.json'))
      assert.equal(edit(prior.toString(),name,req.edits).body,body)
      items.set('SKILL.md',prior)
    }
    const earlier=items.get('SKILL.md').toString()
    assert.equal(digest(earlier),change.after)
    assert.equal(bundleHash(items),change.proposal)
    assert.equal(versionOf(earlier),'0.16.10')
    const old=name==='ai-se-migration'?'移行後の連携を追記した未採用案':'0.16.2 追試用 審査候補'
    const original=earlier.replace('0.16.10 審査候補（2026年12月14日改訂）',old)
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
  const current={version:'0.16.19',bundle:inventory[name]}
  assertLabel(items,current)
  items.set('references/paths.md',Buffer.from('別の参照手順'))
  assert.throws(()=>assertLabel(items,current),/版表示を再利用/)
  items.set('SKILL.md',Buffer.from('版なし'))
  assert.throws(()=>assertLabel(items,current),/版表示なし/)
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
  const before='0.16.19 審査候補'
  const reused=revise({...spec,edits:[...spec.edits,{before,after:'0.16.7 審査候補'}]},temp(t))
  assert.deepEqual(reused.versionReview,{previous:'0.16.19',candidate:'0.16.7',
    needsNewLabel:true,publicationApproved:false})
  spec.edits.push({before,after:'0.16.20 審査候補'})
  const changed=revise(spec,temp(t))
  assert.deepEqual(changed.versionReview,{previous:'0.16.19',candidate:'0.16.20',
    needsNewLabel:false,publicationApproved:false})
  assert.equal(versionReview('','').needsNewLabel,true)
})
test('X01〜X52 作成支援ツールの固定した合成入力を現在の実装で再実行',()=>{
  const actual=factoryChecks()
  assert.deepEqual(actual,read(join(base,'evidence/factory-checks.json')))
  assert.ok(actual.length===52&&actual.every(r=>r.ok))
})

test('H01 v0.16.9の影響調査を隔離して復元し、本文改訂・資料改訂の旧審査記録を再現',async t=>{
  const name='ai-se-impact',prefix='skills/'+name+'/'
  const request=read(join(base,'evidence/inquiry/request.json'))
  const items=skillFiles(join(base,prefix))
  for(const {file='SKILL.md',before,after} of request.edits){
    const old=edit(items.get(file).toString(),name,[{before:after,after:before}],file)
    items.set(file,Buffer.from(old.body))
  }
  assert.equal(bundleHash(items),history.prior[name].bundle)
  assert.equal(versionOf(items.get('SKILL.md').toString()),'0.16.7')
  // Bind the current revision code to the recovered baseline only in a temporary copy.
  const root=temp(t)
  for(const path of ['src','skills','tools/sources.json','evidence/revisions.json'])
    fs.cpSync(join(base,path),join(root,path),{recursive:true})
  const manifest=join(root,'src/payload.json'),pins=read(manifest)
  for(const [file,data] of items){
    fs.writeFileSync(join(root,prefix,file),data)
    pins[prefix+file]=digest(data)
  }
  fs.writeFileSync(manifest,JSON.stringify(pins))
  const legacy=await import(pathToFileURL(join(root,'src/revision.mjs')))
  for(const [name,hash] of [
    ['revision','ad6778ea2a2f5237314d41542252fbcb83e3d437d81dff78f3ea82fef5c8174b'],
    ['pagination','12b899778cbfaba91e25584bbabee7d7cbd46da639db693aa936da5bb5de26ef']
  ]){
    const spec=read(join(base,'examples',name+'.json'))
    spec.baseHash=request.baseHash
    spec.baseBundleHash=request.baseBundleHash
    const dir=temp(t),draft=legacy.revise(spec,dir)
    assert.equal(digest(fs.readFileSync(join(draft.folder,'../review.json'))),hash)
    assert.equal(legacy.verifyRevision(spec,dir).versionReview.needsNewLabel,true)
    assert.throws(()=>revise(spec,temp(t)),/基準版のハッシュ/)
  }
})
test('H01 v0.16.19の本文改訂・資料改訂は新しい審査記録に照合',t=>{
  for(const [name,hash] of [
    ['revision','291c490f57cb5f6fce5f3dcf3c6ffc53c44ec25224e57a07ae31bdaf73710504'],
    ['pagination','f9c2d61972f7c782bd0b7d0fc77316f3c2df8245c60424e174a3c31fc4181e64']
  ]){
    const spec=read(join(base,'examples',name+'.json'))
    const dir=temp(t),draft=revise(spec,dir)
    assert.equal(digest(fs.readFileSync(join(draft.folder,'../review.json'))),hash)
    assert.deepEqual(verifyRevision(spec,dir).versionReview,{previous:'0.16.19',candidate:'0.16.19',
      needsNewLabel:true,publicationApproved:false})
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

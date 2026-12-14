import assert from 'node:assert/strict'
import test from 'node:test'
import {join} from 'node:path'
import {mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {revise,verifyRevision} from '../src/revision.mjs'
import {skillFiles,bundleHash} from '../src/skill-review.mjs'
import {versionOf} from '../src/skill-version.mjs'
import {checkCurrentSkill} from '../tools/label-history.mjs'

const labels=read(join(base,'src/reviewed-labels.json'))
test('H01 旧9版の全15本と移行の未採用案を収録し、v0.16.9の履歴を維持',()=>{
  const {prior}=read(join(base,'evidence/revisions.json'))
  assert.deepEqual(Object.keys(labels).sort(),Object.keys(prior).sort())
  assert.equal(Object.keys(labels).length,15)
  assert.equal(Object.values(labels).flatMap(Object.keys).length,22)
  for(const [name,{version,bundle}] of Object.entries(prior)){
    if(version)assert.equal(labels[name][version],bundle)
  }
  assert.deepEqual(Object.keys(labels['ai-se-migration']),['0.16.1 第3稿','0.16.10','0.16.23','0.16.24','0.16.25'])
  assert.equal(labels['ai-se-migration']['0.16.25'],bundleHash(skillFiles(join(base,'skills/ai-se-migration'))))
  assert.deepEqual(Object.keys(labels['ai-se-impact']),['0.16.1','0.16.7','0.16.19'])
  assert.deepEqual(Object.keys(labels['ai-se-skill-factory']),['0.16.2','0.16.10'])
})

test('H01 v0.16.29と同じ現行15本は過去の審査履歴と分けて照合し、同じ表示で資料だけ違っても拒否',()=>{
  const record=read(join(base,'evidence/upgrade-1629.json'))
  assert.equal(record.previous,'0.16.29')
  assert.equal(record.verifiedPayloadChanges,0)
  const approved=read(join(base,'test/bundles.json'))
  assert.deepEqual(Object.keys(approved).sort(),Object.keys(labels).sort())
  const current={}
  for(const [name,hash] of Object.entries(approved)){
    const files=skillFiles(join(base,'skills',name))
    current[name]=checkCurrentSkill(name,files,hash)
    files.set('references/extra.md',Buffer.from('合成試験'))
    assert.throws(()=>checkCurrentSkill(name,files,hash),{code:'ERR_ASSERTION'})
  }
  assert.equal(current['ai-se-skill-factory'],'0.16.27')
  assert.ok(!Object.hasOwn(labels['ai-se-skill-factory'],'0.16.27'))
})

function checkLabel(name,candidate,needsNewLabel){
  using dir=mkdtempDisposableSync(join(tmpdir(),'改訂の識別-'))
  const spec=read(join(base,'examples/revision.json'))
  const files=skillFiles(join(base,'skills',name))
  const body=files.get('SKILL.md'),previous=versionOf(body.toString())
  assert.ok(previous)
  const title=body.toString().split('\n')[5]
  const edits=[{before:title,after:title+'（合成試験）'}]
  if(candidate!==previous)edits.push({before:previous+' 審査候補',after:candidate+' 審査候補'})
  Object.assign(spec,{name,baseHash:digest(body),baseBundleHash:bundleHash(files),edits})
  const {versionReview}=revise(spec,dir.path)
  assert.deepEqual(versionReview,{previous,candidate,needsNewLabel,publicationApproved:false})
  assert.deepEqual(verifyRevision(spec,dir.path).versionReview,versionReview)
}

for(const [name,history] of Object.entries(labels)){
  test('H01 収録した版・稿の再使用を検出 '+name,()=>{
    for(const label of Object.keys(history))checkLabel(name,label,true)
  })
}

test('H01 移行・作成手順の現行表示と新規の表示を区別し、どちらも未承認',()=>{
  checkLabel('ai-se-migration','0.16.25',true)
  checkLabel('ai-se-migration','0.16.26',false)
  checkLabel('ai-se-skill-factory','0.16.27',true)
  checkLabel('ai-se-skill-factory','0.16.28',false)
})

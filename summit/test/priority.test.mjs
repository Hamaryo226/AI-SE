import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {base,release} from '../src/distribution.mjs'
import {controlBytes,parseJson,digest} from '../src/policy.mjs'
import {reconcile} from '../tools/priority.mjs'

const bytes=controlBytes(join(base,'evidence/priority/studies.json'))
const facts=parseJson(bytes)
test('作成指針の過去2試験の照合記録は改訂前後の本文を特定し、実製品の承認を与えない',()=>{
  assert.equal(digest(bytes),'2b3da6f9427ac35d258edc0417bc4b577fa136368615853be67504be5b5e1ab6')
  assert.equal(facts.release,release)
  assert.equal(facts.previous,digest(controlBytes(join(base,'evidence/priority/current.md'))))
  assert.equal(facts.candidate,digest(controlBytes(join(base,'skills/ai-se-skill-factory/SKILL.md'))))
  assert.deepEqual(facts.exchange.before.failures,['K01','K02','K03','K04','L03','M04','M05'])
  assert.deepEqual(facts.exchange.after,{exact:3,passed:32,failures:[]})
  assert.deepEqual(facts.allocation.before,facts.allocation.after)
  assert.deepEqual(facts.allocation.after,{complete:3,arrays:36})
  assert.equal(facts.liveProducts,false)
  assert.equal(facts.humanAcceptance,'pending')
  assert.equal(facts.publicationApproved,false)
})
test('再照合先が空の場合も同名の別ZIPがある場合も試験済みと判定しない',()=>{
  using temp=fs.mkdtempDisposableSync(join(tmpdir(),'原票 照合-'))
  assert.throws(()=>reconcile(temp.path),/審査資料の指紋不一致/)
  for(const name of Object.keys(facts.archives))fs.writeFileSync(join(temp.path,name),'wrong',{flag:'wx'})
  assert.throws(()=>reconcile(temp.path),/審査資料の指紋不一致/)
})
test('改訂前の審査資料のリンク先3点が欠落・差し替えなく読める',()=>{
  const folder=join(base,'evidence/priority')
  const body=controlBytes(join(folder,'current.md')).toString()
  const links=[...body.matchAll(/\]\((references\/[a-z]+\.md)\)/g)].map(m=>m[1])
  assert.deepEqual([...new Set(links)].sort(),['references/cases.md','references/commands.md','references/evaluation.md'])
  const review=parseJson(controlBytes(join(folder,'review.json')))
  for(const link of links){
    const archived=controlBytes(join(folder,link))
    assert.equal(digest(archived),review.resources[link])
    assert.deepEqual(archived,controlBytes(join(base,'skills/ai-se-skill-factory',link)))
  }
})

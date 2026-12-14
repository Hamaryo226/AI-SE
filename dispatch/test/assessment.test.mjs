import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {grade,results} from '../assess.mjs'
import {parseJson} from '../../src/policy.mjs'

const read=key=>readFileSync(new URL('../'+key,import.meta.url))
const panel=()=>[1,2].map(i=>parseJson(read('exercise/repeat'+i+'.json')))
const names=[...'BKY']

test('回答12件の採点結果と保存済み判定が一致し、人間承認は未了',()=>{
  const r=results()
  assert.deepEqual(r,parseJson(read('evidence/grades.json')))
  assert.equal(r.humanApproval,'pending')
  assert.equal(r.scope,'development-only')
  assert.deepEqual([r.original,r.proposal,r.revised].map(arr=>arr.map(x=>x.critical)),[
    [9,9,9],[9,9,9],[8,9,8]
  ])
})

test('採点者不足、回答の混入、項目の欠落・追加・重複を拒否',()=>{
  assert.throws(()=>grade(names,panel().slice(1)))
  for(const edit of [j=>delete j.B.delta, j=>j.K.extra=[true,[1]],j=>j.D=j.B,j=>delete j.Y]){
    const pair=panel()
    edit(pair[1])
    assert.throws(()=>grade(names,pair))
  }
  assert.throws(()=>parseJson(Buffer.from('{"B":{},"B":{}}')))
})

test('根拠の行番号や否決理由の欠落を検出',()=>{
  for(const bad of [[true,[]],[false,[]],[false,[],' '],[true,[0]],[true,[9999]],[true,[1,1]],['yes',[1]]]){
    const pair=panel()
    pair[0].B.epoch=bad
    assert.throws(()=>grade(names,pair))
  }
})

test('判定が割れた重大項目は加点せずに差し戻す',()=>{
  const pair=panel()
  const base=grade(names,pair)[0]
  pair[0].B.verdict=[false,[],'判定不一致の模擬']
  const result=grade(names,pair)[0]
  assert.deepEqual(result.disputed,['verdict'])
  assert.equal(result.critical,base.critical-1)
  assert.equal(result.action,'return')
})

test('第2案と第3案も変更は連携の節に限定し、案件固有値や非表示の指示を含めない',()=>{
  const original='../preview/skills/ai-se-migration/'
  for(const dir of ['revised','third']){
    const path=dir+'/ai-se-migration/'
    for(const file of ['references/compare.md','scripts/compare.mjs'])
      assert.deepEqual(read(path+file),read(original+file))
    const body=read(path+'SKILL.md').toString()
    const extra=body.match(/^## 移行後も旧キーで連携する場合\n[\s\S]*?(?=^## 報告と再開\n)/m)[0]
    assert.doesNotMatch(extra.normalize('NFKC'),/[a-z0-9]|設問|正答|採点|配点|答案|追試|解答|問題文|[\p{Cf}<>]/iu)
    assert.equal(body.replace(extra,'').replace(/^移行後の連携を追記した未採用案 ｜/m,'0.16.1 第3稿 審査候補 ｜'),
      read(original+'SKILL.md').toString())
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {lockFix,exercise} from '../lock-fix.mjs'
import {file,sha} from '../package.mjs'

const target=process.env.AI_SE_TARGET??process.cwd()
function fixture(t){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'配布候補 照合-'))
  t.after(()=>temp.remove())
  const original=join(temp.path,'元の試料')
  fs.mkdirSync(join(original,'src'),{recursive:true})
  for(const key of ['ai-se.mjs','src/distribution.mjs'])fs.copyFileSync(join(target,key),join(original,key))
  return {original,path:join(temp.path,'別の出力先')}
}

test('A08 競合6件を拒否し、既存44試験も検証。採用・実機合格にはしない',()=>{
  const record=exercise(target)
  assert.equal(record.lockOnlyExit,2)
  assert.equal(record.changedExit,1)
  assert.equal(record.blocked,6)
  assert.deepEqual(record.noOpBlocked,['install','update','fleet','direct'])
  assert.equal(record.existingRegression,44)
  assert.equal(record.adopted,false)
  assert.equal(record.fieldVerified,false)
})

test('A08 元と別の新規領域に2ファイルだけを出力し、上書きしない',t=>{
  const {original,path}=fixture(t)
  const {hashes}=lockFix(original,path)
  assert.equal(Object.keys(hashes).length,2)
  for(const [key,{before,candidate}] of Object.entries(hashes)){
    assert.equal(sha(file(join(original,key))),before)
    assert.equal(sha(file(join(path,key))),candidate)
    assert.notEqual(before,candidate)
  }
  assert.throws(()=>lockFix(original,join(original,'写し')),/対象の外/)
  const memo=join(path,'ai-se.mjs')
  fs.appendFileSync(memo,'// review')
  const changed=sha(file(memo))
  assert.throws(()=>lockFix(original,path),{code:'EEXIST'})
  assert.equal(sha(file(memo)),changed)
})
test('A08 対象版に差異があれば部分的な出力を作る前に停止する',t=>{
  const {original,path}=fixture(t)
  fs.appendFileSync(join(original,'ai-se.mjs'),' ')
  assert.throws(()=>lockFix(original,path),/対象版不一致/)
  assert.equal(fs.existsSync(path),false)
})

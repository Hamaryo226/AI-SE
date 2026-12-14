import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {digest} from '../src/policy.mjs'
import {report as basic} from '../tools/field.mjs'
import {prepare,report,template} from '../tools/field-coverage.mjs'
import {setup} from './field-fixture.mjs'

// Synthetic observations only. The fixture rewrites both hashes for every edit.
function filled(t){
  const {dir,plans,fixture}=setup(t)
  const records=plans.flatMap((plan,i)=>plan.tests.map(task=>fixture(i,task.test)))
  assert.equal(records.length,66)
  assert.equal(report(dir).readyForReview,true)
  return {dir,first:records[0],last:records.at(-1)}
}

test('A04 日本語・全角・改行を含む個別記録は充足し、1項目の欠測は保留する',t=>{
  const {dir,first,last}=filled(t)
  first.data.observation='役割を確認した。\r\n未割当は０件。'
  first.write({retest:'一覧を開く。\n件数を照合する。'},'合格','試験Ａ\r\n確認した役割は２４件。')
  last.write({},'合格','試験Ｂ\r\n確認した役割は２４件。')
  const result=report(dir)
  assert.equal(result.recorded,66)
  assert.equal(result.readyForReview,true)
  assert.equal(result.humanAcceptance,'未判定')
  first.write({checks:{...first.data.checks,roles:null}})
  const held=report(dir)
  assert.equal(held.readyForReview,false)
  assert.equal(held.recorded,65)
  assert.equal(held.unverified,1)
  assert.equal(held.failed,0)
  assert.deepEqual(held.cells[0].details[0].missing,['E01.roles'])
})

test('A04 66件中1件でも証跡が不可視文字だけなら拒否する',t=>{
  const {dir,last}=filled(t)
  for(const body of ['\u200b','\u2060','\ufe0f','\u3164','\t\u200d\r\n\u3000\ufeff']){
    last.write({},'合格',body)
    assert.throws(()=>report(dir),/実機/,'U+'+body.codePointAt(0).toString(16))
  }
})

test('A04 別環境の証跡を幅・空白・不可視文字だけ変えて再利用できない',t=>{
  const {dir,first,last}=filled(t)
  const original='試験E01のログを確認'
  first.write({},'合格',original)
  assert.equal(report(dir).readyForReview,true)
  for(const body of ['試験Ｅ０１のログを確認','試 験E01のログを確認','試験E01の\r\nログを確認',
    '試験E01のロ\u200bグを確認','試験E01のﾛｸﾞを確認','試験Ｅ０１のロク\u2060\u3099を　確認']){
    assert.notEqual(body,original)
    last.write({},'合格',body)
    assert.throws(()=>report(dir),/実機/,body)
  }
})

test('A04 未記入の票は保留し、不可視文字だけの環境で雛形を発行しない',t=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'AI-SE 空票-'))
  const blank=join(tmp.path,'記録')
  prepare(blank)
  assert.deepEqual(report(blank),report())
  assert.equal(basic(blank).readyForReview,false)
  const {dir,ids,sheets,save}=setup(t)
  sheets[0].environment.model='\u200b'
  save(0)
  assert.throws(()=>template(dir,ids[0],'E01'),/実機/)
})

test('A04 観測・再現手順・環境が不可視文字だけなら拒否する',t=>{
  const {dir,sheets,save,fixture}=setup(t)
  const {data,write}=fixture(0,'E01')
  const invisible='\u200b\u2060'
  const original=data.observation
  data.observation=invisible
  write()
  assert.throws(()=>basic(dir),/実機/)
  assert.throws(()=>report(dir),/実機/)
  data.observation=original
  write({retest:invisible})
  assert.throws(()=>report(dir),/実機/)
  write()
  assert.equal(report(dir).recorded,1)
  sheets[0].environment.model=invisible
  save(0)
  assert.throws(()=>basic(dir),/実機/)
})

test('A04 基本票の証跡も不可視文字だけの記録・流用・元のバイト列の変更を拒否する',t=>{
  const {dir,save,fixture,store}=setup(t)
  const first=fixture(0,'E01').row
  const second=fixture(0,'E02').row
  function replace(row,body){
    store(row.proof,body)
    row.sha256=digest(body)
    save(0)
  }
  replace(first,'確認した件数は１件。')
  replace(second,'確認した件数は２件。')
  assert.equal(basic(dir).cells[0].recorded,2)
  store(second.proof,'確認した件数は2件。')
  assert.throws(()=>basic(dir),/実機/)
  for(const body of ['\u200b','確 認した件数は1件。','確認した件数は１件。\u200b']){
    replace(second,body)
    assert.throws(()=>basic(dir),/実機/)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {digest} from '../src/policy.mjs'
import {visible,fingerprint} from '../src/witness.mjs'
test('可読な文字のない入力や制御文字を含む観測を集計しない',()=>{
  for(const value of [null,0,{},false,'',' \n\t　','\u200b','\u3164','\uffa0','\u2060','\ufe0f',
    '。\n…','\u0300','\u202e\u2066','\ud800','記録\0','記録\u001b[2J','記録\u0085']){
    assert.equal(visible(value),false)
    assert.equal(fingerprint(value),null)
  }
})
test('表記ゆれの比較は原本の指紋を置換しない。日付、記号の差、異なる観測は残す',()=>{
  const values=['テスト ガイド 12件','テスト\u2800ガイド 12件','テストガイド１２件','ﾃｽﾄｶﾞｲﾄﾞ\t12件','テストカ\u200b\u3099イ\r\nド12 件']
  assert.equal(new Set(values.map(fingerprint)).size,1)
  assert.equal(new Set(values.map(digest)).size,values.length)
  for(const value of values)assert.equal(visible(value),true)
  const distinct=['2026-12-14','2026-12-15','残高 +10円','残高 -10円','ガイド','カイト','読取可','読取不可']
  assert.equal(new Set(distinct.map(fingerprint)).size,distinct.length)
})

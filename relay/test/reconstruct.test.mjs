import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

// 各 handoff から手で転記した架空の入力と、別に筆算した期待値。
// 原文が変わったら転記と期待値を再確認する。実際の新旧版の出力は測定しない。
function example(id, pin, title, check) {
  const [author, key] = id
  test(`third-${author} / ${key}  ${title}`, () => {
    const file = new URL(`../evidence/third-${author}.json`, import.meta.url)
    const {handoff} = JSON.parse(readFileSync(file, 'utf8'))[key]
    assert.equal(createHash('sha256').update(handoff).digest('hex'), pin, '引き継ぎ原文の変更')
    check()
  })
}

for (const [id, pin, book, counts] of [
  ['aA', '78fff2409a529d9bea2cc2631bc27a9c73fbdee2bdc8e8ea0880babeedaa7a9e', 30, [27,28,30,32,33]],
  ['bA', '7d4e9158bdf6c10935ee9f9473afc508f46fe55ce26619609bb52130312bb35c', 30, [27,28,30,32,33]],
  ['cA', '57346470f11b9350cb34b1e3adc63747be0d4c5ce4ea931d8c58b3399bade764', 40, [37,38,40,42,43]]
]) {
  example(id, pin, '在庫の符号付き差異と要確認判定 5件', () => {
    const result = counts.map(actual => {
      const difference = actual - book
      return [difference, Math.abs(difference) >= 2]
    })
    assert.deepEqual(result, [[-3,true],[-2,true],[0,false],[2,true],[3,true]])
  })
}

// 時刻はすべて2026年の日本時間。実行環境のタイムゾーンに依存させない。
const jst = (date, time = '00:00:00') => Date.parse(`2026-${date}T${time}+09:00`)
const day = 24 * 60 * 60 * 1000
const start = jst('04-01')
const end = jst('05-01')
const monthDays = (end - start) / day

for (const [id, pin, prepaid, dates, expected] of [
  ['aB', 'a679805cf163c3e85d82e6a70399df01f96606b92316fb7474dad641ee8063a9',
    1000, ['04-01','04-29','04-30','05-01'], [[30,1000],[2,66],[1,33],[0,0]]],
  ['cB', '7ac4550b7ba26ab8647a9d154de3e64005f22ff577cdd60a88b539a76de7b893',
    1001, ['04-01','04-16','04-30','05-01'], [[30,1001],[15,500],[1,33],[0,0]]]
]) {
  example(id, pin, '解約日を含む未利用日数と返金額 4件', () => {
    assert.equal(monthDays, 30)
    const result = dates.map(date => {
      const unused = (end - jst(date)) / day
      return [unused, Math.floor(prepaid * unused / monthDays)]
    })
    assert.deepEqual(result, expected)
  })
}

example('bB', '19d20aa9152a8146d16a364a185c4c31e5520d7d79fdd02c97af2dccb2236794',
  '解約日を除く利用日数・確定額・調整額 4件', () => {
    const monthly = 1000
    const billed = 1000
    assert.equal(monthDays, 30)
    const result = ['04-02','04-03','04-30','05-01'].map(date => {
      const used = (jst(date) - start) / day
      const charge = Math.floor(monthly * used / monthDays)
      return [used, charge, charge - billed]
    })
    assert.deepEqual(result, [[1,33,-967],[2,66,-934],[29,966,-34],[30,1000,0]])
  })

for (const [id, pin, times, offsetSeconds] of [
  ['aC', '476ed25fc602a06f3e79a15adb751b019d954fca01da71e3823779a1de0e4b51',
    ['09:59:59','10:00:00','10:00:01'], [-1,0,1]],
  ['cC', '76409f883bde0683859d4c88aec7f25c24a5900d0b44d6fd14ba18e0237f2f6e',
    ['09:59:00','10:00:00','10:01:00'], [-60,0,60]]
]) {
  example(id, pin, '返品の168時間期限との差と受付可否 3件', () => {
    const received = jst('06-01', '10:00:00')
    const deadline = received + 168 * 60 * 60 * 1000
    assert.equal(deadline, jst('06-08', '10:00:00'))
    const applications = times.map(time => jst('06-08', time))
    assert.deepEqual(applications.map(t => (t - deadline) / 1000), offsetSeconds)
    assert.deepEqual(applications.map(t => received <= t && t <= deadline), [true,true,false])
  })
}

example('bC', '18464b43ffc79c92db3bc3488de25ac4524cdbbbfb4fde59a0cb04324fc8d848',
  '返品の7暦日の期日と受付可否 3件', () => {
    const received = jst('06-01', '12:00')
    const firstMidnight = jst('06-01')
    const lastDay = firstMidnight + 6 * day
    assert.equal(lastDay, jst('06-07'))
    const applications = [jst('06-07', '23:59'), jst('06-08', '00:00'), jst('06-08', '00:01')]
    assert.deepEqual(applications.map(t => received <= t && t < lastDay + day), [true,false,false])
  })

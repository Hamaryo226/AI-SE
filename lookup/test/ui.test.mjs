import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canLookup, createLookup, initial } from '../modern/lookup.ts'

const old = '00001234'
const mapped = { id: '000000001234', fee: 1005, renew: true }
const other = { id: '000012340000', fee: 8499, renew: false }
const headers = { 'X-Member-Lookup': '1' }
const json = row => Response.json(row, { headers })
const empty = status => new Response(null, { status, headers })
const raw = text => new Response(text, { headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' } })

// 全要求を保留し、キャンセルに反応しない通信を模擬する。実際の fetch は呼ばない。
function fixture() {
  const calls = []
  const states = [initial]
  const ui = createLookup(state => states.push(state), (url, init) => {
    const pending = Promise.withResolvers()
    calls.push({ url, init, ...pending })
    return pending.promise
  })
  function check(status, member) {
    const state = states.at(-1)
    assert.equal(state.status, status)
    if (member) assert.deepEqual(state.member, member)
    else assert.ok(!('member' in state))
  }
  return { ui, states, calls, check }
}

test('初期未選択、空欄、桁不足、過長、非数字、変換途中に照会せず、桁から種類を推測しない', async () => {
  const { ui, states, calls, check } = fixture()
  check('idle')
  assert.equal(initial.mode, null)
  for (const mode of [null, 'other', 'legacy', 'current']) {
    if (mode) ui.select(mode)
    const valid = mode === 'legacy' ? old : other.id
    const wrong = mode === 'legacy' ? other.id : old
    for (const number of ['', '0000', valid.slice(1), valid + '1', wrong, valid + '\n',
      ' ' + valid, valid + ' ', '０' + valid.slice(1), '+' + valid.slice(1),
      valid.slice(0, -1) + 'a', Number(valid), null, ...(mode === null || mode === 'other' ? [valid] : [])]) {
      ui.edit(number)
      assert.equal(canLookup(states.at(-1)), false)
      await ui.submit()
      check('invalid')
    }
    ui.edit(valid, true)
    await ui.submit()
    check('idle')
    ui.edit(valid)
    check('idle')
  }
  assert.equal(calls.length, 0)
})

test('先頭ゼロを保ち本文だけで完全一致を要求し、新番号の先頭8桁との衝突と末尾の異なる移行先を扱う', async () => {
  const { ui, states, calls, check } = fixture()
  for (const [mode, number, member] of [
    ['legacy', old, mapped],
    ['current', other.id, other],
    ['legacy', old, { id: '123456789012', fee: 0, renew: false }],
    ['current', '000000000000', { id: '000000000000', fee: 9999999999, renew: true }]
  ]) {
    ui.select(mode)
    check('idle')
    assert.equal(states.at(-1).number, '')
    ui.edit(number)
    assert.ok(canLookup(states.at(-1)))
    const pending = ui.submit()
    check('loading')
    const { url, init, resolve } = calls.at(-1)
    assert.equal(url, '/api/members/lookup')
    assert.deepEqual(init, {
      method: 'POST', mode: 'same-origin', cache: 'no-store', redirect: 'error',
      referrerPolicy: 'no-referrer', signal: init.signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ mode, number })
    })
    resolve(json(member))
    await pending
    check('found', member)
  }
  assert.equal(calls.length, 4)
})

test('貼り付けと変換開始で旧結果を消し、改行の自動除去や過長の切り詰めで照会しない', async () => {
  const { ui, check, calls, states } = fixture()
  for (const [mode, number] of [['legacy', old], ['current', mapped.id]]) {
    ui.select(mode)
    for (const bad of [undefined, '', number + '\n', number + '\r', ' ' + number, '０' + number]) {
      ui.edit(number)
      const pending = ui.submit()
      calls.at(-1).resolve(json(mapped))
      await pending
      check('found', mapped)
      assert.equal(ui.checkPaste(bad), false)
      check('invalid')
      assert.equal(states.at(-1).number, '')
    }
    const over = number + '1234'
    assert.equal(ui.checkPaste(over), true)
    ui.edit(over)
    const count = calls.length
    await ui.submit()
    check('invalid')
    assert.equal(states.at(-1).number, over)
    assert.equal(calls.length, count)
    ui.edit(number)
    const pending = ui.submit()
    calls.at(-1).resolve(json(mapped))
    await pending
    ui.edit(number, true)
    check('idle')
    assert.equal(canLookup(states.at(-1)), false)
  }
})

test('同じ番号の再照会ごとに旧結果を破棄し、空本文の既知エラーだけを区別する', async () => {
  const { ui, check, calls } = fixture()
  ui.select('legacy')
  ui.edit(old)
  for (const [code, status] of [[400, 'invalid'], [403, 'forbidden'], [404, 'missing'],
    [409, 'conflict'], [503, 'failed'], [204, 'failed'], [302, 'failed']]) {
    const first = ui.submit()
    calls.at(-1).resolve(json(mapped))
    await first
    check('found', mapped)
    const next = ui.submit()
    check('loading')
    calls.at(-1).resolve(empty(code))
    await next
    check(status)
  }
  for (const status of [201, 400, 403, 404, 409]) {
    const pending = ui.submit()
    calls.at(-1).resolve(new Response(JSON.stringify(other), { status, headers }))
    await pending
    check('failed')
  }
  const failure = ui.submit()
  calls.at(-1).reject(new Error('offline'))
  await failure
  check('failed')
})

test('新番号不一致、余分な項目、型や範囲の異常、重複キー、丸めで整数に見える値を表示しない', async () => {
  const { ui, calls, check } = fixture()
  ui.select('current')
  ui.edit(mapped.id)
  const invalid = [
    null, true, [], [mapped], [mapped, other], {}, other, { ...mapped, tenant: 'A' },
    { id: mapped.id, fee: 1 }, { ...mapped, renew: 'true' }, { ...mapped, renew: 1 },
    ...[-1, 0.5, 10000000000, '1005', null, false].map(fee => ({ ...mapped, fee }))
  ]
  for (const response of [
    ...invalid.map(json), empty(200), raw('{'), new Response(JSON.stringify(mapped), { headers }),
    raw('{"id":"000012340000","id":"000000001234","fee":10,"renew":true}'),
    ...['1.00000000000000001', '1e-999', '1e2', '-0', '0.0'].map(value =>
      raw('{"id":"000000001234","fee":' + value + ',"renew":true}'))
  ]) {
    const pending = ui.submit()
    calls.at(-1).resolve(response)
    await pending
    check('failed')
  }
  ui.select('legacy')
  ui.edit(old)
  for (const id of [old, 123456789012, mapped.id + '0', mapped.id + '\n', '０00000001234']) {
    const pending = ui.submit()
    calls.at(-1).resolve(json({ ...mapped, id }))
    await pending
    check('failed')
  }
})

test('入力・切替・再照会が進んだ後の遅い成功や失敗で新しい表示を上書きしない', async () => {
  const { ui, states, calls, check } = fixture()
  ui.select('legacy')
  ui.edit(old)
  const first = ui.submit()
  ui.edit('000')
  check('idle')
  assert.ok(calls[0].init.signal.aborted)
  ui.edit(old)
  const second = ui.submit()
  ui.select('current')
  check('idle')
  assert.ok(calls[1].init.signal.aborted)
  ui.edit(other.id)
  const third = ui.submit()
  const latest = ui.submit()
  assert.ok(calls[2].init.signal.aborted)
  calls[3].resolve(json(other))
  await latest
  check('found', other)
  const count = states.length
  calls[2].resolve(json({ ...other, fee: 0 }))
  calls[1].reject(new Error('late'))
  calls[0].resolve(json(mapped))
  await Promise.all([first, second, third])
  assert.equal(states.length, count)
  check('found', other)
})

test('本文受信中の編集・破棄後に通知や再送が発生しない', async () => {
  const { ui, states, calls, check } = fixture()
  ui.select('legacy')
  ui.edit(old)
  const first = ui.submit()
  const body = Promise.withResolvers()
  const reading = Promise.withResolvers()
  const response = json(mapped)
  response.text = () => { reading.resolve(); return body.promise }
  calls[0].resolve(response)
  await reading.promise
  ui.edit('')
  body.resolve(JSON.stringify(mapped))
  await first
  check('idle')
  ui.edit(old)
  const next = ui.submit()
  const count = states.length
  ui.dispose()
  assert.ok(calls[1].init.signal.aborted)
  calls[1].resolve(json(mapped))
  await next
  ui.select('current')
  ui.edit(mapped.id)
  await ui.submit()
  assert.equal(states.length, count)
  assert.equal(calls.length, 2)
})

test('Vue 候補の静的確認。桁切り詰めや数値変換を避け、入力・破棄・明示送信を照会処理に結ぶ', () => {
  const markup = readFileSync(new URL('../modern/Members.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(markup, /maxlength|v-model|type="number"|onMounted|fetch\(|startsWith/i)
  for (const part of ['@submit.prevent="lookup.submit"', '@input="edit"', '@paste="paste"',
    '@compositionstart="edit"', '@compositionend="edit"', 'lookup.dispose()', "window.addEventListener('pagehide', lookup.clear)",
    '再照会する', '@click="lookup.clear"', ':disabled="!canLookup(view)"',
    "lookup.select('legacy')", "lookup.select('current')", "view.status === 'found'"]) {
    assert.ok(markup.includes(part), part)
  }
})

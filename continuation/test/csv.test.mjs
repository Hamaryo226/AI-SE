import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseTable } from '../csv.mjs'

const template = readFileSync(new URL('../../impact/skills/ai-se-impact/assets/impact.csv', import.meta.url))
const header = template.toString().replace(/\r?\n$/, '')
const record = (id = 'A1', kind = '直接変更', request = 'R1') =>
  [request, id, '', '', '', '', kind, '', '', '', '', '', '', '', ''].join(',')
const table = row => Buffer.from(header + '\n' + row)
const reject = bytes => assert.throws(() => parseTable(bytes), { message: '影響表CSVが不正です' })

test('実テンプレートと同じ15列を順に抽出し、引用・改行・空白・式の文字列を保持する', () => {
  assert.deepEqual(parseTable(template), [])
  const csv = '\uFEFF' + header + '\r\n' +
    '" 依頼１ ",A1,"入口,出口","""値""",旧,新,間接影響,版,位置,"一\r\n\r\n二\n三",重大,低,T1,窓口,"=SUM(1,2)"'
  const bytes = Buffer.from(csv)
  const [row] = parseTable(bytes)
  assert.deepEqual(Object.keys(row), header.split(','))
  assert.deepEqual(row, {
    要求ID: ' 依頼１ ', 影響ID: 'A1', 経路: '入口,出口', 項目: '"値"', 現行契約: '旧', 変更案: '新',
    影響区分: '間接影響', 根拠版: '版', 該当箇所: '位置', 伝播理由または反証: '一\r\n\r\n二\n三',
    重大度: '重大', 確信度: '低', 試験ID: 'T1', 照会先: '窓口', 残件: '=SUM(1,2)'
  })
  assert.deepEqual(bytes, Buffer.from(csv))
})

test('4区分・同一要求の複数行・空欄・末尾改行の有無を許す', () => {
  const kinds = ['直接変更', '間接影響', '変更不要', '未調査']
  const data = kinds.map((kind, i) => record('00' + i, kind)).join('\n')
  for (const end of ['', '\n', '\r\n']) {
    const rows = parseTable(table(data + end))
    assert.deepEqual(rows.map(row => row.影響区分), kinds)
    assert.deepEqual(rows.map(row => row.影響ID), ['000', '001', '002', '003'])
    assert.ok(rows.every(row => row.残件 === ''))
  }
})

test('正しいUTF-8の境界と文字としての置換記号を保持し、壊れたバイトは拒否する', () => {
  const tail = '\u007F\u0080\u07FF\u0800\uD7FF\uE000\uFFFD\uFFFF\u{10000}\u{10FFFF}'
  const prefix = table(record())
  assert.equal(parseTable(table(record() + tail))[0].残件, tail)
  for (const hex of ['80', 'c080', 'e08080', 'eda080', 'f0808080', 'f4908080', 'f09f92', 'ff']) {
    reject(Buffer.concat([prefix, Buffer.from(hex, 'hex')]))
  }
  reject(Buffer.from('\uFEFF\uFEFF' + header))
  reject(header)
})

test('空・見出し違い・空行・単独CR・列の過不足を拒否する', () => {
  for (const input of ['', '\n', header.replace('要求ID,影響ID', '影響ID,要求ID'),
    header + ' ', header + ',', header + '\r' + record(), record()]) reject(Buffer.from(input))
  for (const row of ['\n', '\r\n' + record(), record() + '\n\n', record() + '\r',
    record() + '\n \n' + record('B'), record().slice(0, -1), record() + ',']) reject(table(row))
})

test('不正な引用は入力内容を例外に含めず拒否する', () => {
  for (const bad of ['"秘密', '秘"密', '"秘密" ', '"秘"密"', '"秘密"""x', '"秘密""']) {
    reject(table(record() + bad))
    reject(table(record('B', '未調査', bad)))
  }
})

test('不可視のID・範囲外の影響ID・重複・不正な区分を拒否する', () => {
  for (const blank of ['', '""', ' \t　', '\u200B\uFEFF\u2060', '\u2800', '\u3164', '\u0301', '"\r\n"']) {
    reject(table(record('A', '直接変更', blank)))
    reject(table(record(blank)))
  }
  for (const id of ['a', 'Ａ１', ' A1', 'A1 ', 'A-1', 'A\u200B1', '"A1\n"']) reject(table(record(id)))
  reject(table(record() + '\n' + record('"A1"', '変更不要', 'R2')))
  for (const kind of ['', '保留', '未調査 ', '間接\u200B影響']) reject(table(record('A', kind)))
})

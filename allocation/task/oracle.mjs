import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const exam = readFileSync(new URL('./exam.md', import.meta.url), 'utf8')
function table(key) {
  const rows = exam.split(/\r?\n/)
  const start = rows.findIndex(s => s.startsWith('| ' + key + ' |'))
  assert(start >= 0)
  const cells = s => s.slice(1, -1).split('|').map(v => v.trim())
  const header = cells(rows[start])
  const data = []
  for (let i = start + 2; rows[i]?.startsWith('|'); i++) {
    const values = cells(rows[i])
    assert.equal(values.length, header.length)
    data.push(Object.fromEntries(header.map((k,j) => [k, values[j]])))
  }
  return data
}
const source = table('行ID')
const plans = table('案')
assert.equal(source.length, 24)
assert.equal(new Set(source.map(r => r.行ID)).size, source.length)
assert.deepEqual(plans.map(p => p.案), ['A','B','C'])

function reason(r) {
  if (r.同意 === '否') return '同意が否'
  if (r.機材 === '持込' && r.検査 === '否') return '持込で検査が否'
  if (r.同意 === '未') return '同意が未確認'
  if (r.機材 === '持込' && r.検査 === '未') return '持込で検査が未確認'
  const missing = ['指名数','準備分','受付回'].find(k => r[k] === '-')
  return missing ? missing + 'が未確認' : ''
}
const fields = {
  集客: ['登壇','指名数','準備分','受付回','行ID'],
  短時間: ['準備分','登壇','指名数','受付回','行ID']
}
const rules = {
  登壇: '初登壇',
  指名数: '指名数の多い順',
  準備分: '準備分の短い順',
  受付回: '受付回の小さい順',
  行ID: '行IDの昇順'
}
function value(r,k) {
  if (k === '登壇') return Number(r[k] === '再')
  if (k === '行ID') return r[k]
  if (k === '指名数') return -Number(r[k])
  return Number(r[k])
}
function solve(p) {
  const rows = source.map(r => r.行ID === p.検査訂正 ? {...r,検査:'可'} : {...r})
  const byID = Object.fromEntries(rows.map(r => [r.行ID,r]))
  const hold = [], excluded = [], candidates = []
  for (const r of rows) {
    const why = reason(r)
    if (why.endsWith('否')) excluded.push(r.行ID)
    else if (why) hold.push(r.行ID)
    else candidates.push(r)
  }
  const order = fields[p.順位方式]
  function decisive(a,b) {
    return order.find(k => value(a,k) !== value(b,k))
  }
  candidates.sort((a,b) => {
    const k = decisive(a,b)
    return k ? (value(a,k) < value(b,k) ? -1 : 1) : 0
  })
  const selected = [], skipped = new Map()
  function allocate(pool, limit) {
    for (const r of pool) {
      if (selected.length >= limit) break
      if (selected.includes(r.行ID)) continue
      const conflicts = []
      for (const k of ['会社', '分野']) {
        const prior = selected.filter(id => byID[id][k] === r[k])
        const cap = Number(p[k + '上限'])
        if (prior.length >= cap) {
          conflicts.push(prior.join('・') + 'で' + k + '「' + r[k] + '」の上限' + cap + '枠に達した')
        }
      }
      if (conflicts.length) skipped.set(r.行ID, conflicts.join('。また、'))
      else selected.push(r.行ID)
    }
  }
  allocate(candidates.filter(r => r.分野 === p.先行分野), Number(p.先行枠))
  const reserved = [...selected]
  const reserveSkips = [...skipped.keys()]
  allocate(candidates, Number(p.総枠))
  const wait = candidates.map(r => r.行ID).filter(id => !selected.includes(id))
  assert.deepEqual([...selected,...wait,...hold,...excluded].sort(), Object.keys(byID).sort())
  function skip(id) {
    assert(skipped.has(id) && wait.includes(id))
    return id + 'は' + skipped.get(id) + 'ため補欠。'
  }
  function compare(x,y) {
    const a = byID[x], b = byID[y]
    assert(selected.includes(x) && wait.includes(y))
    const k = decisive(a,b)
    if (k === '行ID') return x + 'と' + y + 'は受付回まで同じなので、行IDの昇順で' + x + 'が先になり、'
    return x + 'は準備' + a[k] + '分で、' + y + 'の' + b[k] + '分より短いため、'
  }
  let basis = '総枠' + p.総枠 + 'のうち' + selected.length + '枠を採択。最優先は' + rules[order[0]] + '。'
  if (p.案 === 'A') {
    basis += skip('E17') + skip('E08') + compare('E06','E19') + '最後の枠に入る。E19は補欠。'
  } else if (p.案 === 'B') {
    basis += compare('E10','E17') + 'E10を採択。' + skip('E17') + skip('E01')
  } else {
    basis += p.検査訂正 + 'は持込の検査が未から可になり保留から候補に移る。'
    basis += p.先行分野 + 'の先行採択は' + reserved.join('、') + 'の順。'
    basis += reserveSkips.map(skip).join('') + '通常枠でも先行分を含め、' + skip('E06')
    basis += '指名数が同じでも' + compare('E22','E03') + '最後の枠に入る。E03は補欠。'
  }
  return {id:p.案, selected, wait, hold:hold.sort(), excluded:excluded.sort(), basis}
}
const cases = plans.map(solve)
const why = id => reason(source.find(r => r.行ID === id))
const note = '常設では検査を無視し、E06は候補、E15は' + why('E15') + 'で保留。E07は' +
  why('E07') + '、E11は' + why('E11') + 'のため、他の欄の未確認による保留より対象外が優先。E18は' + why('E18') + 'で保留。'
console.log(JSON.stringify({cases,note}, null, 2))

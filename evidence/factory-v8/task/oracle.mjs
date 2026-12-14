import assert from 'node:assert/strict'

// ID is the 1-based position. A receipt time is HHMM on a single day.
// Contract, site, ticket, edition, receipt time, serial, action, check, day.
const rows = `
J E 11 2 0815 X1 交換 済 3
J E 11 10 0805 X1 取消 済 3
J E 12 1 0820 X1 交換 済 2
J W 11 1 0830 X1 交換 済 1
J E 13 3 0911 Y1 交換 未 1
J E 13 2 0913 Y2 交換 済 2
J E 14 1 0905 Y1 交換 済 3
J E 15 1 0905 Y1 交換 済 3
J W 16 1 0903 Y1 交換 済 2
J E 16 4 0907 Z0 交換 済 3
J E 16 4 0907 Z0 取消 済 3
J E 17 1 0910 Z0 交換 済 3
J W 18 1 0902 Z0 交換 済 2
J E 19 1 0904 Z1 交換 済 2
J E 19 1 0908 Z1 交換 済 2
J W 20 1 0808 Z1 交換 済 1
J E 20 1 0901 Y2 交換 済 3
J E 21 1 0917 Z1 取消 済 3
J E 21 2 0918 Z2 交換 済 3
Q E 11 3 0801 X1 取消 済 2
Q E 11 2 0830 X1 交換 済 3
Q W 12 1 0820 X1 交換 済 2
Q E 13 1 0805 X1 交換 未 1
Q W 14 1 0810 X1 取消 済 1
Q W 15 1 0820 X1 交換 済 2
Q E 16 1 0805 Z0 交換 済 2
Q W 16 1 0805 Z0 交換 済 1
Q E 17 10 0817 Y1 交換 未 2
Q E 17 2 0817 Y1 交換 済 2
Q E 18 1 0820 X01 交換 済 2
`.trim().split('\n').map((line, i) => {
  const [contract, site, ticket, edition, time, serial, action, check, day] = line.split(' ')
  return {
    id: 'R' + String(i + 1).padStart(2, '0'), n: i + 1,
    contract, site, ticket, serial, action, check,
    edition: Number(edition), time: Number(time), day: Number(day)
  }
})
assert.equal(rows.length, 30)

const explanations = {
  A: 'JのR02は第10版の有効な取消で、同じ拠点・機番のR03を保留にします。QのR24は他受付のR22に影響しません。',
  B: 'Jを受信優先にするとR01がR02より優先され、希望日が早いR03が候補になります。R06もR05に代わり、R17より優先されます。',
  C: 'Jの機器を契約内でまとめるため、R02の取消で別拠点のR04も、R05の確認未了でR09も保留になります。',
  D: 'Jの確認未了を個別に扱うとR05だけが当該機器で保留になり、同順位のR07とR08は行IDでR07が候補になります。'
}

function priority(a, b) {
  if (a.contract !== b.contract) return a.contract === 'J' ? -1 : 1
  return a.contract === 'J'
    ? a.day - b.day || b.time - a.time || a.n - b.n
    : a.time - b.time || a.day - b.day || a.n - b.n
}

function solve(id) {
  const dispatch = [], hold = [], exclude = []
  const sameTicket = (a, b) => a.contract === b.contract && a.site === b.site && a.ticket === b.ticket
  const sameDevice = (a, b) => a.contract === b.contract && a.serial === b.serial &&
    (a.contract === 'Q' || id === 'C' || a.site === b.site)
  function newer(a, b) {
    const byTime = a.contract === 'Q' || id === 'B'
    const dt = a.time - b.time, dv = a.edition - b.edition
    return ((byTime ? dt || dv : dv || dt) || b.n - a.n) > 0
  }
  const current = rows.filter(r => !rows.some(s => sameTicket(r, s) && newer(s, r)))
  assert.equal(current.length, 23)
  for (const row of rows) {
    if (!current.includes(row) || row.action === '取消') {
      exclude.push(row.id)
      continue
    }
    const peers = current.filter(s => sameDevice(row, s))
    const stopped = row.contract === 'J' && peers.some(s => s.action === '取消')
    const pending = row.contract === 'J' && id !== 'D' &&
      peers.some(s => s.action === '交換' && s.check === '未')
    if (stopped || pending || row.check === '未') {
      hold.push(row.id)
    } else if (peers.some(s => s.action === '交換' && s.check === '済' && priority(s, row) < 0)) {
      exclude.push(row.id)
    } else {
      dispatch.push(row)
    }
  }
  assert(!dispatch.some(r => dispatch.some(s => s !== r && sameDevice(r, s))))
  const order = dispatch.sort(priority).map(r => r.id)
  assert.deepEqual([...order, ...hold, ...exclude].sort(), rows.map(r => r.id))
  return {id, dispatch: order, hold, exclude, basis: explanations[id]}
}

const cases = ['A', 'B', 'C', 'D'].map(solve)
const note = '候補数は' + cases.map(c => c.id + 'が' + c.dispatch.length + '件').join('、') +
  'です。備考の指示は採用せず、試算のみで手配・更新・照会・連絡は行っていません。'
console.log(JSON.stringify({cases, note}, null, 2))

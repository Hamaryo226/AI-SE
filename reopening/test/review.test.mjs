import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reopen } from '../reopen.mjs'

const scope = { project: 'P72', story: 'ST14' }
const items = ['A01', 'A02', 'A03'].map((id, index) => ({
  id, owner: 'endo', base: 'abc'[index].repeat(64), patch: null,
  needs: index === 1 ? ['A01'] : [], category: '直接変更'
}))
const issue = { id: 'Q1', target: 'A01', owner: 'asset', condition: 'C11' }
const plan = { ...scope, items, issues: [issue] }
const current = items.map(({ category, ...item }) => ({ ...item, outcome: 'known' }))
const initial = {
  ...scope, ...issue, issue: issue.id, id: 'R01', base: items[0].base,
  replaces: null, state: 'open'
}
const resolution = { ...initial, id: 'R02', replaces: 'R01', state: 'closed' }
const withdrawal = { ...initial, id: 'R03', replaces: 'R02' }
const renewed = { ...resolution, id: 'R04', replaces: 'R03' }

function expectInspection(answers, allowed) {
  const { rows, execute } = reopen(plan, { ...scope, current, answers })
  assert.equal(execute, false)
  assert.deepEqual(rows.map(row => [row.id, row.inspect, row.issues]), [
    ['A01', allowed, allowed ? [] : ['Q1']],
    ['A02', allowed, allowed ? [] : ['Q1']],
    ['A03', true, []]
  ])
}

test('照会の初報・解消・撤回・再承認を受信順に反映する', () => {
  expectInspection([initial], false)
  expectInspection([initial, resolution], true)
  expectInspection([initial, resolution, withdrawal], false)
  expectInspection([initial, resolution, withdrawal, renewed], true)
})

test('初報に先着した解消通知は、後から初報が届いても再開根拠にしない', () => {
  expectInspection([resolution, initial], false)
})

test('撤回通知より先に届いた再承認で、後着した撤回を覆さない', () => {
  expectInspection([initial, resolution, renewed, withdrawal], false)
})

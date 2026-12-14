import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {render} from '../tools/decision.mjs'
import {base} from '../src/distribution.mjs'
import {compare} from '../lab/proposals/compare.mjs'

test('A03 判断資料は合成結果から再現し、4方式・13条件・14試行と金額を保持',()=>{
  const page=render()
  assert.equal(page,readFileSync(join(base,'lab/proposals/decision.html'),'utf8'))
  assert.equal((page.match(/data-search=/g)||[]).length,13)
  assert.equal((page.match(/data-receipt=/g)||[]).length,14)
  assert.equal((page.match(/type="radio"/g)||[]).length,4)
  assert.equal((page.match(/ checked>/g)||[]).length,1)
  const {receipts,searches}=compare()
  for(const row of receipts){
    const segment=page.split('data-receipt="'+row.id+'"')[1].split('</tr>')[0]
    assert.ok(segment.includes(row.ledgerCount+'件 ／ '+row.ledgerYen.toLocaleString('ja-JP')+'円'))
  }
  for(const [i,key] of ['currentPrefix','oldExact','newPrefix','newExact'].entries()){
    assert.ok(page.includes('for="m'+i+'"'))
    assert.ok(page.includes('#m'+i+':checked~.p'+i))
    const panel=page.split('data-mode="'+key+'"')[1].split('</div>')[0]
    assert.ok(panel.includes(searches[2][key][0]?.id??'0 件'))
  }
  assert.doesNotMatch(page,/undefined|\$\{|<script|<form|<iframe|<embed|<link|<object|\bon\w+=|src=|href=|url\(|https?:/i)
  assert.match(page,/default-src 'none'/)
})

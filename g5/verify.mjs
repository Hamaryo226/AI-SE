import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const read = path => readFileSync(new URL(path,import.meta.url),'utf8')
const field = JSON.parse(read('../ridge/evidence/field.json'))
const ids = [...field.cells.map(c=>c.id),'windows-office','macos-office','isolated-db','dependencies','private','pilot','main']
assert.equal(new Set(ids).size,13)
export function audit(md) {
  const rows = md.split('\n').filter(s=>s.startsWith('|')).slice(2)
    .map(s=>s.split('|').slice(1,-1).map(x=>x.trim()))
  assert.deepEqual(rows.map(r=>r[0]).sort(),[...ids].sort())
  const status = {'実施可能':0,'承認待ち':0,'環境待ち':0}
  for (const r of rows) {
    assert.equal(r.length,10)
    assert.ok(r.every(x=>x && x!=='-'),r[0])
    assert.ok(Object.hasOwn(status,r[6]))
    status[r[6]]++
    assert.match(r[4],/未承認/)
    assert.equal(r[9],'なし')
  }
  return {rows:rows.length,status,authorized:0}
}
if (import.meta.main) {
  assert.match(process.version,/^v24\./)
  const ledger = audit(read('readiness.md'))
  const initial = read('evidence/initial.sha256').trimEnd().split('\n')
  for (const line of initial) {
    const file = line.slice(66)
    let data = readFileSync(new URL('../'+file,import.meta.url))
    if (file==='STATUS.md') {
      const status = data.toString()
      const start = status.indexOf('## 2026年12月15日　G5')
      const end = status.indexOf('## 2026年12月15日　G3')
      assert.ok(start>0 && end>start)
      data = Buffer.from(status.slice(0,start)+status.slice(end))
    }
    assert.equal(createHash('sha256').update(data).digest('hex'),line.slice(0,64),file)
  }
  assert.equal(read('evidence/g3.json'),read('../g3/evidence/result.json'))
  console.log(JSON.stringify({id:'G5',ledger,originalFiles:initial.length,g3Match:true},null,2))
}

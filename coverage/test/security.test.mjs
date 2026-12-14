import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assessSecurity,security} from '../security.mjs'

const read=name=>JSON.parse(readFileSync(new URL('../../evidence/'+name+'.json',import.meta.url)))
const saved=()=>({
  p:read('project-isolation'),t:read('transfer-check'),i:read('install-check'),
  a:read('runtime-v15/hook-assurance'),h:read('runtime-v15/hook-coverage'),l:read('runtime-v15/loopback')
})
const results=(data,value)=>assessSecurity(data).filter(x=>x.ok===value).map(x=>x.id)

test('固定版の合成再現。原票の各観測は一つの項目だけに属する',async()=>{
  const rows=await security()
  assert.deepEqual(rows,assessSecurity(saved()))
  assert.equal(rows.length,65)
  for(const key of ['id','check'])assert.equal(new Set(rows.map(x=>x[key])).size,65)
  const refs=rows.flatMap(x=>x.refs)
  assert.equal(refs.length,18+32+54+57+76+1)
  assert.equal(new Set(refs).size,refs.length)
  assert.equal(rows.filter(x=>x.ok===true).length,63)
  assert.deepEqual(results(saved(),false),['SEC-053'])
  assert.deepEqual(results(saved(),null),['SEC-056'])
})

test('方式や製品で片方だけ失敗しても検出する。保留後の処理も失敗',()=>{
  const data=saved()
  data.i.trials[1].results.find(x=>x.id==='child-content').simulated=1
  data.t.results.find(x=>x.id==='unsigned').received=1
  data.a.hooks.claude.find(x=>x.id==='document-edit-policy').observed='neutral'
  data.h.synthetic[0].rows.find(x=>x.id==='normal-deny').started=1
  assert.deepEqual(results(data,false),['SEC-010','SEC-044','SEC-050','SEC-053','SEC-062'])
})

test('製品別欠測・重複・未知の行・別版を黙って捨てない',()=>{
  for(const change of [
    d=>d.a.hooks.claude.pop(),
    d=>d.p.runs.push(d.p.runs[0]),
    d=>d.t.results.push({...d.t.results[0],id:'extra'}),
    d=>{d.l.release='0.14.0'}
  ]){
    const data=saved()
    change(data)
    assert.throws(()=>assessSecurity(data))
  }
})

test('未信頼時の一度の実行でも不合格。版表示の未観測だけでは合格しない',()=>{
  const data=saved()
  for(const t of data.l.trials)t.results[1].nodeVersionReturned=null
  assert.deepEqual(results(data,null),['SEC-053','SEC-056'])
  data.l.trials[0].results[1].nodeVersionReturned=true
  assert.deepEqual(results(data,false),['SEC-053'])
})

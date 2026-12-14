import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {sprint,upgrades} from '../sprint.mjs'

const read=file=>JSON.parse(readFileSync(new URL('../../'+file,import.meta.url)))
const versions=()=>read('evidence/runtime-v15/upgrade.json')

test('11題と26受け渡しを網羅し合成原票に一致。反復は加算しない',async()=>{
  const rows=await sprint()
  const {sprints}=read('evidence/sprint-assurance.json')
  assert.equal(sprints.length,11)
  const expected=sprints.flatMap(s=>s.transfers.map(t=>t.id))
  const links=rows.slice(0,26).map(r=>r.refs.find(x=>x.includes('#/outputs/')).split('/').at(-1))
  assert.deepEqual(links.sort(),expected.sort())
  assert.equal(rows.filter(r=>r.area==='sprint').length,70)
  assert.equal(rows.filter(r=>r.area==='recovery').length,48)
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length)
  assert.equal(new Set(rows.map(r=>r.check)).size,rows.length)
  assert.deepEqual(rows.filter(r=>r.ok!==true),[])
  for(const {refs} of rows)for(const ref of refs){
    const [file,pointer]=ref.split('#')
    if(file.endsWith('.json')&&pointer)
      assert.notEqual(pointer.slice(1).split('/').reduce((obj,key)=>obj[key],read(file)),undefined,ref)
  }
})

test('4構成のうち1構成だけで発生した更新経路の不一致も該当項目に反映',()=>{
  for(const [index,id] of [[3,'REC-045'],[15,'REC-046'],[16,'REC-047'],[17,'REC-048']]){
    const original=versions()
    original.tests.at(-1).results[index].version='0.0.0'
    assert.deepEqual(upgrades(original).filter(r=>!r.ok).map(r=>r.id),[id])
  }
  const original=versions()
  original.tests[0].originalRestored=false
  assert.equal(upgrades(original).at(-1).ok,false)
  delete original.tests[0].originalRestored
  assert.throws(()=>upgrades(original),/観測が不足/)
})

test('構成が欠測・重複した原票の集計を中止',()=>{
  const lost=versions()
  lost.tests.pop()
  assert.throws(()=>upgrades(lost),assert.AssertionError)
  const duplicate=versions()
  duplicate.tests[1]=duplicate.tests[0]
  assert.throws(()=>upgrades(duplicate),assert.AssertionError)
})

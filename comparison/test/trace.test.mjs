import {test} from 'node:test'
import assert from 'node:assert/strict'
import {report} from '../report.mjs'
import {json,raw,outputs} from '../dispatch.mjs'
import {digest} from '../../verified/src/policy.mjs'
import {readdirSync} from 'node:fs'
import {join,relative,sep} from 'node:path'

test('入力・生成物・回答・審査の全件が対応し、未使用の出力を残さない',()=>{
  const plan=json('plan')
  const expected=plan.jobs.flatMap(outputs).sort()
  const actual=['work','answers'].flatMap(dir=>readdirSync(join(import.meta.dirname,'..',dir),
    {recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>
      relative(join(import.meta.dirname,'..'),join(f.parentPath,f.name)).split(sep).join('/')))
  assert.deepEqual(actual.sort(),expected)
  const record=json('evidence/grade')
  assert.deepEqual(Object.keys(record.outputs).sort(),expected)
  for(const k of expected)assert.equal(record.outputs[k],digest(raw(k)))
  const review=readdirSync(join(import.meta.dirname,'../review')).filter(name=>/^[cu]\d+\.json$/.test(name))
  assert.deepEqual(review.sort(),Object.keys(json('review/assignment').batches).map(k=>k+'.json').sort())
})

test('合計票数と未計測の扱いを確認し、欠測を製品合格や優位性に換算しない',()=>{
  const r=report()
  assert.equal(r.rows.length,48)
  assert.equal(r.measurement.measured,0)
  assert.equal(r.measurement.status,'unmeasured')
  assert.equal(r.measurement.superiority,null)
  assert.equal(r.superiority,null)
  assert(!r.productVerified&&!r.publicationApproved)
  assert(r.amendments.length===2&&r.amendments.every(a=>a.valid))
  for(const [task,fields] of Object.entries(r.agreement))for(const {pairs,same,tally} of Object.values(fields)){
    assert.equal(pairs,task==='create'?12:36)
    assert.equal(Object.values(tally).reduce((a,b)=>a+b),pairs)
    const matching=Object.entries(tally).filter(([k])=>new Set(k.split('/')).size===1)
    assert.equal(same,matching.reduce((n,[,count])=>n+count,0))
  }
})

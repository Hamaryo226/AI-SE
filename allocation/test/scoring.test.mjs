import assert from 'node:assert/strict'
import test from 'node:test'
import {digest} from '../../harbor/src/policy.mjs'
import {compare,order,report,combine} from '../scoring.mjs'
import {columns} from '../machine.mjs'

const rows=()=>order().map(e=>({...e,complete:true,authorOK:true,checks:{scope:true,A:true,'C.wait':true},
  writing:{J01:true},critical:[],unjudged:[],disagreements:[]}))
test('各反復に各指針1件。満点同士には優劣を付けず、承認を付与しない',()=>{
  const r=compare(rows())
  assert.equal(r.result,'両群満点・同点')
  assert.equal(r.publicationApproved,false)
  assert.equal(r.integrated,false)
  assert.equal(r.time,null)
  assert.equal(r.cost,null)
})
test('一部の試行の欠落・重複・群の取り違えを検出',()=>{
  const all=rows()
  assert.throws(()=>compare(all.slice(1)))
  assert.throws(()=>compare([...all.slice(0,-1),all[0]]))
  all[1].group=all[0].group
  assert.throws(()=>compare(all))
})
test('完全正答総数が増えても別の退行があれば保留',()=>{
  const trials=rows()
  const [a,b]=trials.filter(r=>r.group==='current')
  a.complete=b.complete=a.checks.A=b.checks.A=false
  const c=trials.find(r=>r.group==='proposal')
  c.checks['C.wait']=c.complete=false
  c.critical.push('C.wait')
  const r=compare(trials)
  assert.equal(r.proposal.answers.pass,2)
  assert.equal(r.current.answers.pass,1)
  assert.deepEqual(r.regressions,[{section:'checks',key:'C.wait',before:3,after:2}])
  assert.ok(r.reasons.includes('重大な誤り'))
  assert.equal(r.result,'統合保留')
})
test('全回答が合格でも生成物に未判定があれば統合不可',()=>{
  const trials=rows()
  const r=trials.find(r=>r.group==='proposal')
  r.authorOK=r.writing.J01=null
  r.unjudged.push('J01')
  const summary=compare(trials)
  assert.equal(summary.proposal.authors.pending,1)
  assert.equal(summary.proposal.answers.pass,3)
  assert.ok(summary.reasons.includes('判定保留'))
  assert.equal(summary.result,'統合保留')
})
test('実際の作成物と審査原票を照合し、各試行の判定と合計を照合',()=>{
  const result=report()
  assert.equal(digest(JSON.stringify(result.rows.map(({id,hashes})=>({id,body:hashes.body,note:hashes.note})))),
    '86f1a2605690938c55ddf9b45f4a58ce2b4d76d516251c2a800680493c319db6')
  for(const r of result.rows){
    assert.equal(r.complete,combine(Object.values(r.checks)))
    assert.equal(r.authorOK,combine(Object.values(r.writing)))
    assert.equal(Object.keys(r.writing).length,11)
    assert.equal(Object.keys(r.checks).length,22)
    assert.deepEqual(r.mismatches.map(x=>x.field),r.failed.filter(k=>columns.includes(k.split('.')[1])))
    for(const {key,votes} of r.disagreements){
      assert.notEqual(votes[0].ok,votes[1].ok)
      assert.equal({...r.writing,...r.checks}[key],votes.some(v=>v.ok===false)?false:null)
    }
  }
  for(const group of ['current','proposal']){
    const s=result.summary[group],actual=result.rows.filter(r=>r.group===group)
    assert.equal(s.arrays.pass+s.arrays.fail+s.arrays.pending,36)
    assert.equal(s.answers.pass,actual.filter(r=>Object.values(r.checks).every(v=>v===true)).length)
    assert.equal(s.authors.pass,actual.filter(r=>Object.values(r.writing).every(v=>v===true)).length)
    assert.equal(s.criticalTrials,actual.filter(r=>r.critical.length>0).length)
  }
})

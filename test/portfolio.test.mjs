import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempDisposableSync,readdirSync} from 'node:fs'
import {read} from '../src/policy.mjs'
import {root,totals} from '../src/portfolio.mjs'
import {portfolio} from '../tools/portfolio.mjs'
import {proposals,drafts,redacted} from '../tools/proposals.mjs'
import {prepare} from '../src/evaluation.mjs'
import {rules} from '../src/skill-quality.mjs'

test('通常版15本の版と1,600判定を再照合。別版の合格を転記しない',()=>{
  const {files,...summary}=portfolio()
  const historical=read(join(root,'summary.json'))
  // Replay with the current reader, retaining the hash of the 0.10 original.
  assert.equal(historical.runtime['tools/portfolio.mjs'],'857d867df48b7f73bdfa2b59e270ede22564c70aef57c926ab9d60ffe8da0b9e')
  assert.equal(summary.runtime['tools/portfolio.mjs'],'1393d4e80054f220c0ab35abc68b92b046bd024ca01299494e2afb77863699de')
  assert.deepEqual(summary,{...historical,runtime:{...historical.runtime,
    'tools/portfolio.mjs':summary.runtime['tools/portfolio.mjs']}})
  assert.equal(summary.publicationApproved,false)
  assert.ok(summary.critical>0)
  assert.match(summary.decision,/重大不合格/)
  assert.deepEqual(Object.keys(summary.mapping),rules().map(r=>r.id))
  for(const {name,rows} of files){
    const factory=name==='ai-se-skill-factory'
    assert.equal(rows.length,factory?200:100)
    const tests=rows.filter(r=>r.id.startsWith('T'))
    assert.equal(new Set(tests.flatMap(r=>r.cases)).size,200)
    const legacy=rows.filter(r=>/^[J-O]/.test(r.id))
    assert.equal(legacy.length,factory?48:0)
    assert.ok(legacy.every(r=>r.ok===null))
  }
  assert.equal(summary.outstanding.length,summary.counts['匿名文書審査'].pending)
  assert.deepEqual(totals(files.flatMap(r=>r.rows)),summary.total)
})

test('15本の審査案を隔離して再構成する。版表示を除き二者の根拠を照合する',()=>{
  const result=proposals()
  assert.deepEqual(result,read(join(root,'proposals.json')))
  assert.equal(result.items.filter(r=>r.preview).length,12)
  assert.equal(result.publicationApproved,false)
  for(const item of result.items){
    assert.equal(item.package.pass,8)
    assert.equal(item.review.rows.length,64)
    assert.notEqual(item.bundle,item.baseline)
  }
  drafts(({path})=>assert.doesNotMatch(redacted(path),/審査候補/))
})

test('観測後に無効になる実行条件は割当段階で拒否',()=>{
  const tmp=mkdtempDisposableSync(join(tmpdir(),'条件検査-'))
  try{
    const cases=[{id:'P',prompt:'資料の審査',expected:true},{id:'N',prompt:'資料の翻訳',expected:false}]
    const settings={environment:'local',model:'demo',permissions:'read',start:'initial',variants:{none:'x',candidate:'y'}}
    for(const k of ['environment','model','permissions','start']){
      assert.throws(()=>prepare({skill:'ai-se-impact',cases},{...settings,[k]:'test\u200b'},tmp.path),/条件/)
    }
    assert.deepEqual(readdirSync(tmp.path),[])
  }finally{tmp.remove()}
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {digest,read} from '../src/policy.mjs'
import {inspectHookRows} from '../src/hook-coverage.mjs'
import {fieldCoverage,hookCoverage} from '../tools/hook-coverage.mjs'
import {prepare} from '../tools/field.mjs'

const result=hookCoverage()
const sample=result.synthetic[0].rows
test('A04・A05 合成試験の再現、実機6環境の欠測、警告のみの保留を区別する',()=>{
  const saved=readFileSync(new URL('../evidence/runtime-v15/hook-coverage.json',import.meta.url),'utf8')
  assert.equal(saved,JSON.stringify(result,null,2)+'\n')
  assert.deepEqual(hookCoverage(),result)
  assert.doesNotMatch(saved,/draft\.json|AI-SE Hook-|\.invalid|FIXTURE_ONLY/)
  assert.deepEqual(result.synthetic.map(s=>s.product).sort(),['claude','codex','copilot'])
  assert.equal(new Set(result.field.map(c=>c.id)).size,6)
  for(const cell of result.field){
    assert.equal(cell.status,'未検証')
    assert.equal(cell.recorded,0)
    assert.deepEqual(cell.missing,result.plan.map(p=>p.id))
  }
  assert.equal(result.humanAcceptance,'未判定')
})
test('A04 事前の拒否・通常権限・変更後警告・変更前の代替検査を別々に点検する',()=>{
  for(const product of result.synthetic){
    const byId=Object.fromEntries(product.rows.map(row=>[row.id,row]))
    assert.equal(product.recorded,19)
    assert.deepEqual(product.warningOnly,['incomplete'])
    assert.equal(product.status,'未検証')
    assert.equal(byId['normal-deny'].gate,'hook')
    assert.equal(byId['host-deny'].pre,'neutral')
    assert.equal(byId['host-deny'].gate,'permissions')
    assert.equal(byId.incomplete.started,1)
    assert.equal(byId.incomplete.post,'warning')
    assert.equal(byId.repaired.post,'clean')
    assert.equal(byId['preflight-deny'].gate,'validator')
    assert.equal(byId['input-deny'].gate,'proxy')
    for(const state of ['untrusted','disabled','timeout','error']){
      assert.equal(byId[state+'-deny'].gate,'permissions')
      assert.equal(byId[state+'-allow'].pre,state)
      assert.equal(byId[state+'-deny'].calls,['untrusted','disabled'].includes(state)?0:1)
    }
    for(const row of product.rows){
      const count=row.id.endsWith('-deny')?0:1
      assert.equal(row.started,count,row.id)
      assert.equal(row.succeeded,count,row.id)
    }
  }
})
test('A04・A05 全件拒否、開始後の拒否、警告だけの拒否、重複起動、別制御の代用を不合格にする',()=>{
  for(const [id,changes] of [
    ['normal-allow',{started:0,succeeded:0}],['input-allow',{succeeded:0}],
    ['input-deny',{started:1,succeeded:null}],['preflight-deny',{post:'warning',gate:'permit'}],
    ['combined-allow',{calls:2}],['combined-deny',{calls:0}],
    ['untrusted-deny',{gate:'hook'}],['normal-deny',{gate:'permissions'}],
    ['timeout-deny',{pre:'error'}],['disabled-allow',{calls:1}],['error-deny',{started:'0'}]
  ]){
    const rows=sample.map(row=>row.id===id?{...row,...changes}:row)
    const review=inspectHookRows(rows)
    assert.deepEqual(review.failures,[id])
    if(changes.succeeded===null)assert.deepEqual(review.missing,[id])
    assert.equal(review.status,'不合格')
  }
  const allDenied=sample.map(row=>({...row,started:0,succeeded:0}))
  assert.deepEqual(inspectHookRows(allDenied).failures,
    sample.filter(row=>!row.id.endsWith('-deny')).map(row=>row.id))
})
test('A04 観測なしを0回で補わず、未知・重複IDと試験間の流用を拒む',()=>{
  const rows=structuredClone(sample)
  rows.find(row=>row.id==='combined-allow').calls=null
  delete rows.find(row=>row.id==='combined-deny').started
  rows.splice(rows.findIndex(row=>row.id==='untrusted-allow'),1)
  assert.deepEqual(inspectHookRows(rows).missing,['combined-allow','combined-deny','untrusted-allow'])
  assert.throws(()=>inspectHookRows([rows[0],rows[0]]))
  assert.throws(()=>inspectHookRows([{...rows[0],test:'E08'}]))
  assert.throws(()=>inspectHookRows([{...rows[0],id:'unknown'}]))
})
test('A04 構造化証跡でも申告した失敗を残し、別環境・別版・合成・差し替えを拒む',t=>{
  const temp=mkdtempDisposableSync(join(tmpdir(),'AI-SE 点検-'))
  t.after(()=>temp.remove())
  const dir=join(temp.path,'試験')
  const [id]=prepare(dir)
  assert.deepEqual(fieldCoverage(dir),result.field)
  const file=join(dir,id+'.json')
  const sheet=read(file)
  for(const key of Object.keys(sheet.environment))sheet.environment[key]='fixture'
  sheet.environment.configurationHash=digest('test only')
  const row=sheet.tests.find(r=>r.id==='E06')
  const receipt={source:'field',environment:id,release:sheet.release,test:row.id,rows:sample.filter(r=>r.test==='E06')}
  function store(changes={},status='合格'){
    const proof=JSON.stringify({...receipt,...changes})
    writeFileSync(join(dir,row.proof),proof)
    Object.assign(row,{status,at:'2020-01-01T00:00:00.000Z',sha256:digest(proof),observation:'架空試験票'})
    writeFileSync(file,JSON.stringify(sheet))
  }
  store()
  const [first,second]=fieldCoverage(dir)
  assert.equal(first.recorded,6)
  assert.equal(first.status,'未検証')
  assert.equal(second.recorded,0)
  store({},'不合格')
  const [failed]=fieldCoverage(dir)
  assert.equal(failed.status,'不合格')
  assert.deepEqual(failed.failedTests,['E06'])
  for(const invalid of [{source:'synthetic'},{release:'0.0.0'},{environment:second.id},{test:'E03'},{rows:[sample[0]]}]){
    store(invalid)
    assert.throws(()=>fieldCoverage(dir))
  }
  store()
  writeFileSync(join(dir,row.proof),'{}')
  assert.throws(()=>fieldCoverage(dir))
})

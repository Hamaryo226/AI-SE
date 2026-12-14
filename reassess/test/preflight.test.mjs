import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {digest} from '../../harbor/src/policy.mjs'
import {preflight} from '../preflight.mjs'

const root = join(import.meta.dirname,'../..')
const current = file => fs.readFileSync(join(root,'harbor',file),'utf8')
const prior = file => fs.readFileSync(join(root,'impact',file),'utf8')
const field='evidence/field.json', office='evidence/office.json'
const answer='office/sample-expected.json', review='office/sample-review.mjs'
const plan='evidence/upgrade-1617.json', pins='test/upgrade.test.mjs'
const change = (file,edit) => {
  const value=JSON.parse(current(file))
  edit(value)
  return JSON.stringify(value,null,2)+'\n'
}

// All edits target disposable copies. A fresh process also recomputes the
// candidate's module-level Office build after each independent mutation.
function fixture(t) {
  const area = fs.mkdtempDisposableSync(join(tmpdir(),'事前点検 日本語-'))
  t.after(()=>area.remove())
  const cwd=fs.realpathSync(area.path)
  fs.cpSync(join(root,'harbor'),join(cwd,'harbor'),{recursive:true})
  for (const file of ['reassess/preflight.mjs','impact/'+answer])
    fs.cpSync(join(root,file),join(cwd,file))
  function run(code,...args) {
    const r=spawnSync(process.execPath,['reassess/preflight.mjs',...args],{cwd,encoding:'utf8',timeout:15000})
    assert.equal(r.status,code,r.stderr)
    assert.ok(!(r.stdout+r.stderr).includes(cwd))
    if (code===1) return assert.equal(r.stdout,'')
    assert.equal(r.stderr,'')
    const value=JSON.parse(r.stdout)
    assert.equal(value.ok,code===0)
    return value
  }
  function check(edits,...args) {
    const originals = new Map()
    for (const [file,value] of Object.entries(edits)) {
      const path=join(cwd,'harbor',file)
      originals.set(path,fs.readFileSync(path))
      fs.writeFileSync(path,value)
    }
    try {
      const result=run(2,...args)
      for (const [file,value] of Object.entries(edits))
        assert.equal(fs.readFileSync(join(cwd,'harbor',file),'utf8'),value)
      return result
    } finally {
      for (const [file,data] of originals) fs.writeFileSync(file,data)
    }
  }
  return {cwd,run,check}
}

test('現行版の旧8版×7構成、正解表、未測定の両票を照合。生成は新規領域に限定',t=>{
  const {cwd,run}=fixture(t)
  const result=preflight()
  assert.deepEqual(run(0),result)
  assert.deepEqual(result.issues,[])
  assert.equal(result.upgrades.length,8)
  for (const entry of result.upgrades) {
    assert.equal(entry.recordMatches,true)
    assert.equal(entry.calculated,entry.pinned)
    assert.equal(JSON.parse(current(entry.file)).verifiedPlans.length,7)
    assert.ok(entry.rerun.includes(entry.previous+'-preview.zip'))
  }
  assert.equal(result.field.state,'未測定')
  assert.equal(result.office.state,'未測定')
  const output = run(0,'--propose','修正 案')
  const dir=join(cwd,'修正 案')
  assert.deepEqual(output.proposed,[answer,field,office])
  const manifest=()=>JSON.parse(fs.readFileSync(join(dir,'preflight.json')))
  assert.deepEqual(manifest(),output)
  run(1,'--propose','修正 案')
  run(1,'--propose','harbor/new')
  run(1,'--propose','impact/new')
  run(1,'--propose','reassess/new')
  run(1,'--propose')
  assert.deepEqual(manifest(),output)
  assert.deepEqual(fs.readdirSync(join(dir,'evidence')).sort(),['field.json','office.json'])
  for (const file of output.proposed) assert.equal(fs.readFileSync(join(dir,file),'utf8'),current(file))
})

test('旧版の保存記録、更新後の本文だけ旧指紋、固定値だけ古い場合、双方の同時差し替えを区別',t=>{
  const {check}=fixture(t)
  assert.deepEqual(check({[plan]:prior(plan)}).issues,[plan+'#record',plan+'#verifiedPlans'])
  const old=digest(prior('skills/ai-se-migration/SKILL.md'))
  const stale=change(plan,r=>{r.verifiedPlans[0].changes.find(c=>c.path.endsWith('migration/SKILL.md')).to=old})
  const pin=digest(JSON.stringify(JSON.parse(current(plan)).verifiedPlans))
  const stalePin=digest(JSON.stringify(JSON.parse(stale).verifiedPlans))
  const code=current(pins).replace(pin,stalePin)
  assert.deepEqual(check({[plan]:stale}).issues,[plan+'#record',plan+'#verifiedPlans'])
  assert.deepEqual(check({[pins]:code}).issues,['upgrade.test.mjs','planDigests#0.16.17'])
  assert.deepEqual(check({[plan]:stale,[pins]:code}).issues,
    ['upgrade.test.mjs',plan+'#record',plan+'#verifiedPlans','planDigests#0.16.17'])
  assert.deepEqual(check({[plan]:change(plan,r=>{r.productExecution=true})}).issues,[plan+'#record'])
})

test('版を保ったまま実機とOfficeの旧指紋が個別に残ると当該票を特定',t=>{
  const {check}=fixture(t)
  for (const [file,key] of [[field,'planHash'],[office,'build']]) {
    const stale=change(file,r=>{r[key]=JSON.parse(prior(file))[key]})
    assert.deepEqual(check({[file]:stale}).issues,[file+'#'+key])
  }
})

test('Office正解表だけ、照合元だけ、両方が旧版でも検出。初期票には修正後のbuildを使用',t=>{
  const {cwd,check}=fixture(t)
  assert.deepEqual(check({[answer]:prior(answer)}).issues,[answer+'#content',office+'#build'])
  assert.deepEqual(check({[review]:prior(review)}).issues,['sample-review.mjs#answerSHA256',office+'#build'])
  const result=check({[answer]:prior(answer),[review]:prior(review),[field]:prior(field),[office]:prior(office)},
    '--propose','依存関係')
  assert.deepEqual(result.issues,[answer+'#content','sample-review.mjs#answerSHA256',
    field+'#release',field+'#planHash',office+'#release',office+'#build'])
  assert.deepEqual(result.proposed,[answer,field,office])
  for (const file of result.proposed)
    assert.equal(fs.readFileSync(join(cwd,'依存関係',file),'utf8'),current(file))
})

test('実測申告、部分記入、判読不能な記録には空票を生成しない。原文を判定出力に含めない',t=>{
  const {check,cwd}=fixture(t)
  const result=check({
    [field]:change(field,r=>{r.recorded=1;r.cells[0].recorded=1}),
    [office]:change(office,r=>{r.results[0].source='実機'})
  },'--propose','記録あり')
  assert.deepEqual(result.proposed,[answer])
  assert.equal(result.field.state,'記録あり')
  assert.equal(result.office.state,'記録あり')
  assert.equal(fs.existsSync(join(cwd,'記録あり/evidence')),false)
  const partial=check({
    [field]:change(field,r=>{r.cells[0].details[0].note='架空の記入'}),
    [office]:change(office,r=>{r.results[0].blocked=true})
  },'--propose','部分記入')
  assert.deepEqual(partial.proposed,[answer])
  assert.equal(partial.field.state,'要保全')
  assert.equal(partial.office.state,'要保全')
  assert.ok(!JSON.stringify(partial).includes('架空の記入'))
  const corrupt=check({[field]:'{',[office]:current(office).replace('"recorded": 0','"recorded": 1e-400')},
    '--propose','判読不能')
  assert.deepEqual(corrupt.proposed,[answer])
})

test('基準とした旧正解表が変われば、正解表もその派生記録も再固定しない',t=>{
  const {cwd,run}=fixture(t)
  fs.appendFileSync(join(cwd,'impact',answer),' ')
  const result=run(2,'--propose','基準不一致')
  assert.ok(result.issues.includes(answer+'#replay'))
  assert.deepEqual(result.proposed,[field])
})

test('観測用の実装だけ変更された場合、再計算した指紋を初期票に自動採用しない',t=>{
  const {check}=fixture(t)
  const files=['tools/deploy.mjs','office/conflicts.mjs']
  const result=check(Object.fromEntries(files.map(file=>[file,current(file)+'\n'])),'--propose','入力変更')
  for (const file of [field,office]) assert.ok(result.issues.includes(file+'#inputs'))
  assert.deepEqual(result.proposed,[answer])
})

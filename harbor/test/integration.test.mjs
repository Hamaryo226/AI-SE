import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {base,deploy} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'

function temp(t){
  const d=fs.mkdtempDisposableSync(join(tmpdir(),'統合 確認-'))
  t.after(()=>d.remove())
  return fs.realpathSync(d.path)
}

test('審査済みの15本は参照資料を含めて3種の配置先に一致する',t=>{
  const bundles=read(join(base,'test/bundles.json'))
  assert.equal(Object.keys(bundles).length,15)
  const dir=temp(t)
  for(const [product,folder] of Object.entries({codex:'.agents',claude:'.claude',copilot:'.github'})){
    deploy('install',dir,[product],true)
    for(const [name,hash] of Object.entries(bundles)){
      const result=inspectSkill(join(dir,folder,'skills',name))
      assert.deepEqual(result.findings,[])
      assert.equal(result.bundleHash,hash)
    }
    deploy('uninstall',dir,undefined,true)
  }
})

test('配布一覧の参照落ち、原稿の差し替え、追加項目を配置前に拒否する',async t=>{
  const copy=temp(t),root=temp(t)
  const key='tools/sources.json'
  const list=read(join(base,key))
  for(const k of list.filter(k=>k===key||/^(src|skills|roles)\//.test(k))){
    fs.mkdirSync(dirname(join(copy,k)),{recursive:true})
    fs.copyFileSync(join(base,k),join(copy,k))
  }
  const module=await import(pathToFileURL(join(copy,'src/distribution.mjs')))
  const check=()=>assert.throws(()=>module.deploy('install',root,['codex'],true),/配布元/)
  for(const missing of ['skills/ai-se-deliverables/references/sync.md','skills/ai-se-impact/references/classification.md']){
    fs.writeFileSync(join(copy,key),JSON.stringify(list.filter(p=>p!==missing)))
    check()
  }
  fs.writeFileSync(join(copy,key),JSON.stringify([...list,'roles/ai-se-extra.md']))
  check()
  fs.writeFileSync(join(copy,key),JSON.stringify(list))
  fs.appendFileSync(join(copy,'roles/ai-se-analyst.md'),'追加')
  check()
  assert.deepEqual(fs.readdirSync(root),[])
})

test('未確定の例、法人確定、誤った日付でCLIの保留・正常・異常を分ける',t=>{
  const dir=temp(t),file=join(dir,'synthetic.json')
  const input=read(join(base,'examples/affiliation.json'))
  function call(status){
    fs.writeFileSync(file,JSON.stringify(input))
    const r=spawnSync(process.execPath,[join(base,'ai-se.mjs'),'affiliation',file],{cwd:dir,encoding:'utf8'})
    assert.equal(r.status,status,r.stderr)
    if(status!==1)return JSON.parse(r.stdout)
    assert.equal(r.stdout,'')
  }
  assert.deepEqual(call(2).gap,[2,6])
  input.register.find(r=>r.branch==='Z02').until='2026-07-01'
  assert.equal(call(0).status,'resolved')
  input.asOf='2026-02-29'
  call(1)
})

test('配布ロック中は差分ゼロの再導入・再更新も拒否してロックを保持する',t=>{
  const root=temp(t),lock=join(root,'.ai-se/deploy.lock')
  deploy('install',root,['codex'],true)
  fs.writeFileSync(lock,'既存のロック')
  for(const op of ['install','update']){
    assert.deepEqual(deploy(op,root,['codex'],false).changes,[])
    assert.throws(()=>deploy(op,root,['codex'],true),/lock|ロック/)
    assert.equal(fs.readFileSync(lock,'utf8'),'既存のロック')
  }
})

test('支店人数がJSONの丸めで整数になる場合も所属を確定しない',t=>{
  const dir=temp(t),file=join(dir,'fraction.json')
  const input=read(join(base,'examples/affiliation.json'))
  const text=JSON.stringify(input).replace('"count":3','"count":1000000000.00000001')
  assert.equal(JSON.parse(text).counts[0].count,1e9)
  fs.writeFileSync(file,text)
  const r=spawnSync(process.execPath,[join(base,'ai-se.mjs'),'affiliation',file],{cwd:dir,encoding:'utf8'})
  assert.equal(r.status,1)
  assert.match(r.stderr,/整数/)
  assert.equal(r.stdout,'')
})

test('実機・納品物の未検証記録は対象版の初期状態と一致し、合成結果を含めない',async()=>{
  const {report:field}=await import('../tools/field-coverage.mjs')
  const {report:office}=await import('../office/field-review.mjs')
  const devices=field(),documents=office()
  assert.deepEqual(devices,read(join(base,'evidence/field.json')))
  assert.deepEqual(documents,read(join(base,'evidence/office.json')))
  assert.equal(devices.unverified,66)
  assert.equal(devices.readyForReview,false)
  assert.equal(documents.deliverables.unverified,24)
  assert.equal(documents.readyForReview,false)
})

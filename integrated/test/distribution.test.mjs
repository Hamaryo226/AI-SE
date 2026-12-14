import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,relative} from 'node:path'
import {pathToFileURL} from 'node:url'
import {base,deploy,doctor,products,release} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'

const manifest='.ai-se/state/release.json'
const previous='.ai-se/state/previous.json'
const hooks='.codex/hooks.json'
const runtime='.ai-se/runtime/policy.mjs'
const original='{ "hooks": { "SessionStart": [] }, "note": "手元の設定" }\r\n'
function temp(t) {
  const root=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'一括 配布-')))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  return root
}
function write(root,k,text) {
  fs.mkdirSync(dirname(join(root,k)),{recursive:true})
  fs.writeFileSync(join(root,k),text)
}
function project(t){
  const root=temp(t)
  write(root,hooks,original)
  write(root,'.claude/settings.json','{"theme":"dark"}')
  write(root,'.agents/skills/ai-se-impact/memo.md','個人のメモ')
  write(root,'.ai-se/state/notes.txt','手順')
  return root
}
// Empty directories may remain. Include lock files, staging files and file modes in the comparison.
function snapshot(root){
  const files={}
  for(const entry of fs.readdirSync(root,{recursive:true,withFileTypes:true})){
    if(entry.isDirectory())continue
    const path=join(entry.parentPath,entry.name)
    files[relative(root,path)]=[digest(fs.readFileSync(path)),fs.statSync(path).mode]
  }
  return files
}
const run=(root,op)=>deploy(op,root,['codex'],true)
function legacy(root){
  run(root,'install')
  const record=read(join(root,manifest))
  delete record.recoveryHash
  record.version='0.2.0'
  const content='// previous release'
  write(root,runtime,content)
  record.files[runtime]=digest(content)
  write(root,manifest,JSON.stringify(record))
}

for(const op of ['install','update','rollback','uninstall'])test('A08 '+op+' の終盤で書込失敗。復元と再試行',t=>{
  const root=project(t)
  if(op!=='install')legacy(root)
  if(['rollback','uninstall'].includes(op))run(root,'update')
  if(op==='uninstall'&&process.platform!=='win32')fs.chmodSync(join(root,runtime),0o640)
  const before=snapshot(root)
  const remove=op==='uninstall'
  const method=remove?'unlinkSync':'renameSync'
  const file=join(root,remove?'.ai-se/state/.gitignore':manifest)
  const policyPath=relative(root,join(root,runtime))
  const originalCall=fs[method]
  let injected=false
  t.mock.method(fs,method,(...args)=>{
    if(!injected&&args.at(-1)===file){
      injected=true
      assert.notDeepEqual(snapshot(root)[policyPath],before[policyPath])
      throw Error('故障注入')
    }
    return originalCall(...args)
  })
  assert.throws(()=>run(root,op),/故障注入/)
  assert.ok(injected)
  assert.deepEqual(snapshot(root),before)
  run(root,op)
  const status=doctor(root)
  assert.equal(status.installed,!remove)
  assert.equal(status.version,remove?undefined:op==='rollback'?'0.2.0':release)
  if(!remove)assert.equal(status.filesMatch,true)
})

test('A08 障害発生時の同時編集を保持し、残りの項目を復元する',t=>{
  const root=project(t)
  const before=snapshot(root)
  const rename=fs.renameSync
  t.mock.method(fs,'renameSync',(from,to)=>{
    if(to===join(root,manifest)){
      write(root,hooks,'{"note":"利用者の追記"}')
      throw Error('故障注入')
    }
    return rename(from,to)
  })
  assert.throws(()=>run(root,'install'),/自動復元未完了.*hooks.json/)
  assert.equal(read(join(root,hooks)).note,'利用者の追記')
  write(root,hooks,original)
  assert.deepEqual(snapshot(root),before)
})

test('A08 旧形式の更新、双方向の復帰、再導入と解除で利用者ファイルを維持する',t=>{
  const root=project(t), before=snapshot(root)
  legacy(root)
  assert.equal(doctor(root).version,'0.2.0')
  run(root,'update')
  const updated=snapshot(root)
  assert.deepEqual(run(root,'install').changes,[])
  assert.deepEqual(run(root,'update').changes,[])
  run(root,'rollback')
  assert.equal(doctor(root).version,'0.2.0')
  run(root,'rollback')
  assert.deepEqual(snapshot(root),updated)
  run(root,'uninstall')
  assert.deepEqual(snapshot(root),before)
})

function rejectCorruption(root){
  const before=snapshot(root)
  assert.throws(()=>doctor(root),/台帳|復元|バックアップ/)
  for(const op of ['update','rollback','uninstall']){
    assert.throws(()=>run(root,op),/台帳|復元|バックアップ/)
    assert.deepEqual(snapshot(root),before)
  }
}
test('A08 台帳の原設定の欠損・破損、異なる製品の項目、ハッシュ欠損を拒否',t=>{
  const root=project(t)
  run(root,'install')
  const current=read(join(root,manifest))
  for(const modify of [
    r=>delete r.original[hooks],
    r=>r.original[hooks]+=' ',
    r=>r.files['.claude/settings.json']=digest('{"theme":"dark"}'),
    r=>delete r.files[hooks],
    r=>r.files[runtime]=null,
    r=>r.version='0.2.0',
    r=>delete r.files[Object.keys(r.files).find(k=>k.includes('/agents/'))],
    r=>delete r.recoveryHash
  ]){
    const record=structuredClone(current)
    modify(record)
    write(root,manifest,JSON.stringify(record))
    rejectCorruption(root)
  }
})
test('A08 バックアップの欠損と内容・ハッシュ両方の変更を検出し、上書きしない',t=>{
  const root=project(t)
  legacy(root)
  run(root,'update')
  const saved=read(join(root,previous))
  fs.unlinkSync(join(root,previous))
  rejectCorruption(root)
  saved.files[runtime]='unexpected'
  saved.record.files[runtime]=digest('unexpected')
  write(root,previous,JSON.stringify(saved))
  rejectCorruption(root)
})
test('A08 旧形式でもバックアップの内容・項目・原設定の不一致を拒否',t=>{
  const root=project(t)
  legacy(root)
  const record=read(join(root,manifest))
  const files=Object.fromEntries(Object.keys(record.files).map(k=>[k,fs.readFileSync(join(root,k),'utf8')]))
  for(const modify of [
    b=>b.files[runtime]='unexpected',
    b=>delete b.files[hooks],
    b=>b.files['.agents/skills/ai-se-impact/memo.md']=null,
    b=>b.record.original[hooks]='{}',
    b=>delete b.record.files[runtime]
  ]){
    const backup=structuredClone({record,files})
    modify(backup)
    write(root,previous,JSON.stringify(backup))
    rejectCorruption(root)
  }
})
test('A08 配布元に残る未登録の設定・下書き・OSファイルを除外する',async t=>{
  const copy=temp(t),root=project(t)
  const list='tools/sources.json'
  for(const key of read(join(base,list))) {
    if(key===list||/^(src|skills|roles)\//.test(key))write(copy,key,fs.readFileSync(join(base,key)))
  }
  for(const key of ['skills/ai-se-impact/memo.md','skills/ai-se-impact/.env','roles/.DS_Store','roles/ai-se-local.md'])
    write(copy,key,'配布対象外')
  const isolated=await import(pathToFileURL(join(copy,'src/distribution.mjs')))
  isolated.deploy('install',root,['codex'],true)
  assert.equal(doctor(root).filesMatch,true)
  const files=read(join(root,manifest)).files
  assert.ok(Object.keys(files).every(k=>!/(memo\.md|\.env|ai-se-local|\.DS_Store)/.test(k)))
  assert.equal(fs.readFileSync(join(root,'.agents/skills/ai-se-impact/memo.md'),'utf8'),'個人のメモ')
})
test('A08 3製品とも直接配置済みのスキルをインストーラーが上書きしない',t=>{
  const folders={codex:'.agents',claude:'.claude',copilot:'.github'}
  for(const product of products){
    const root=temp(t)
    const key='skills/ai-se-impact'
    const destination=join(root,folders[product],key)
    for(const file of read(join(base,'tools/sources.json')).filter(k=>k.startsWith(key+'/')))
      write(join(root,folders[product]),file,fs.readFileSync(join(base,file)))
    fs.appendFileSync(join(destination,'SKILL.md'),'\n利用者の追記\n')
    const before=snapshot(root)
    assert.throws(()=>deploy('install',root,[product],true),/同名ファイルあり/)
    assert.deepEqual(snapshot(root),before)
  }
})

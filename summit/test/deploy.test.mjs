import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,relative,dirname} from 'node:path'
import {spawnSync} from 'node:child_process'
import {base,direct,deploy,doctor,fleet,release} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {exercise} from '../tools/deploy.mjs'

const config='.codex/hooks.json',ledger='.ai-se/state/release.json'
const original='{ "hooks": { "SessionStart": [] }, "note": "既存設定" }\r\n'
const cli=(...args)=>spawnSync(process.execPath,[join(base,'tools/deploy.mjs'),...args],{encoding:'utf8'})
function temp(t){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'組織 配布-'))
  t.after(()=>temp.remove())
  return fs.realpathSync(temp.path)
}
function write(file,text){
  fs.mkdirSync(dirname(file),{recursive:true})
  fs.writeFileSync(file,text)
}
function snapshot(root){
  const result={}
  for(const file of fs.readdirSync(root,{withFileTypes:true,recursive:true})){
    if(file.isDirectory())continue
    const path=join(file.parentPath,file.name)
    result[relative(root,path)]=[digest(fs.readFileSync(path)),fs.statSync(path).mode]
  }
  return result
}
function sites(t){
  const root=temp(t)
  const targets=['第一 案件','第二 案件'].map(name=>{
    const dir=join(root,name)
    write(join(dir,config),original)
    if(process.platform!=='win32')fs.chmodSync(join(dir,config),0o640)
    write(join(dir,'.agents/skills/手元メモ.md'),'利用者の作業')
    return {dir,products:['codex']}
  })
  const [a,b]=targets.map(s=>s.dir)
  const batch=(operation,apply=true)=>fleet({version:release,operation,targets},apply)
  return {root,a,b,batch}
}

test('A08 3方式と単独・併用で配布内容、再導入、解除後の原本を照合する',()=>{
  assert.equal(exercise().results.length,7)
})
test('A08 直接配置は計画を別管理し、既存の同一ファイルを解除対象に含めない',t=>{
  const root=temp(t),dir=join(root,'プロジェクト 一式')
  const file=join(root,'直接 計画.json')
  const skill='skills/ai-se-impact/SKILL.md'
  write(join(dir,'.agents',skill),fs.readFileSync(join(base,skill)))
  write(join(dir,'個人メモ.md'),'利用者の変更')
  const before=snapshot(dir)
  assert.equal(cli('plan',dir,'codex',join(dir,'plan.json')).status,1)
  const planned=cli('plan',dir,'codex',file)
  assert.equal(planned.status,0,planned.stderr)
  const {sha256,files}=JSON.parse(planned.stdout)
  assert.equal(files.filter(f=>!f.added).length,1)
  assert.equal(cli('plan',dir,'codex',file).status,1)
  assert.equal(cli('apply',dir,file,'0'.repeat(64),'--apply').status,1)
  assert.equal(cli('apply',dir,file,sha256).status,0)
  assert.deepEqual(snapshot(dir),before)
  assert.equal(cli('apply',dir,file,sha256,'--apply').status,0)
  assert.equal(doctor(dir).installed,false)
  assert.ok(direct(dir,['codex']).files.every(f=>!f.added))
  const installed=snapshot(dir)
  assert.equal(cli('remove',dir,file,sha256).status,0)
  assert.deepEqual(snapshot(dir),installed)
  assert.equal(cli('remove',dir,file,sha256,'--apply').status,0)
  assert.deepEqual(snapshot(dir),before)
})
test('A08 直接配置は設定の衝突、別案件・別版・差分の流用と手元の変更を拒否する',t=>{
  const dir=temp(t),other=temp(t)
  const targets=['codex']
  const expected=direct(dir,targets)
  write(join(other,config),original)
  const before=snapshot(other)
  assert.throws(()=>direct(other,targets),/異なります/)
  assert.deepEqual(snapshot(other),before)
  for(const mismatch of [
    {...expected,root:other},{...expected,version:'0.0.0'},{...expected,files:expected.files.slice(1)}
  ])assert.throws(()=>direct(dir,targets,{expected:mismatch,apply:true}),/不一致/)
  assert.deepEqual(snapshot(dir),{})
  direct(dir,targets,{expected,apply:true})
  fs.appendFileSync(join(dir,config),' ')
  const modified=snapshot(dir)
  assert.throws(()=>direct(dir,targets,{expected,remove:true,apply:true}),/異なります/)
  assert.deepEqual(snapshot(dir),modified)
  deploy('install',other,targets,true)
  assert.throws(()=>direct(other,targets),/管理領域/)
})
test('A08 一括の配布先が重複・親子、製品指定に誤り、設定に複数リンクの場合は全件保留',t=>{
  const {root,a,b,batch}=sites(t)
  const before=snapshot(root)
  for(const second of [{dir:a},{dir:root},{dir:b,product:['codex']},{dir:b,products:null}]){
    assert.throws(()=>fleet({operation:'install',version:release,targets:[{dir:a},second]},true))
    assert.deepEqual(snapshot(root),before)
  }
  fs.linkSync(join(b,config),join(b,'利用者の別名.json'))
  const linked=snapshot(root)
  assert.throws(()=>batch('install'),/リンク/)
  assert.deepEqual(snapshot(root),linked)
})
test('A08 後続のロック取得失敗は先行分を書き込まず既存のロックだけを残す',t=>{
  const {root,b,batch}=sites(t)
  write(join(b,'.ai-se/deploy.lock'),'別の処理')
  const before=snapshot(root)
  assert.throws(()=>batch('install'),{code:'EEXIST'})
  assert.deepEqual(snapshot(root),before)
})

for(const op of ['install','update','rollback','uninstall'])test('A08 一括 '+op+' の最終先で失敗。全案件の設定・履歴・権限を復元して再実行',t=>{
  const {root,a,b,batch}=sites(t)
  if(op!=='install'){
    batch('install')
    // Simulate the supported legacy record format for both projects.
    for(const dir of [a,b]){
      const record=read(join(dir,ledger))
      record.version='0.2.0'
      delete record.recoveryHash
      write(join(dir,ledger),JSON.stringify(record))
    }
    if(op!=='update')batch('update')
  }
  const before=snapshot(root),first=snapshot(a)
  batch(op,false)
  assert.deepEqual(snapshot(root),before)
  let injected=false
  const method=op==='uninstall'?'unlinkSync':'renameSync'
  const originalCall=fs[method]
  t.mock.method(fs,method,(...args)=>{
    if(!injected&&args.at(-1)===join(b,ledger)){
      injected=true
      assert.notDeepEqual(snapshot(a)[relative(a,join(a,ledger))],first[relative(a,join(a,ledger))])
      throw Error('最終先の故障')
    }
    return originalCall(...args)
  })
  assert.throws(()=>batch(op),/最終先の故障/)
  assert.ok(injected)
  assert.deepEqual(snapshot(root),before)
  batch(op)
  for(const dir of [a,b]){
    assert.equal(doctor(dir).version,op==='uninstall'?undefined:op==='rollback'?'0.2.0':release)
    if(op==='uninstall')assert.equal(fs.readFileSync(join(dir,config),'utf8'),original)
  }
})
test('A08 一括の先行先に発生した手元の追記を読戻し時に検出し、追記以外を復元する',t=>{
  const {root,a,b,batch}=sites(t)
  const before=snapshot(root)
  const rename=fs.renameSync
  let injected=false
  t.mock.method(fs,'renameSync',(from,to)=>{
    rename(from,to)
    if(!injected&&to===join(b,ledger)){
      injected=true
      write(join(a,config),'{"note":"利用者の編集"}')
    }
  })
  assert.throws(()=>batch('install'),/自動復元未完了.*hooks.json/)
  assert.equal(read(join(a,config)).note,'利用者の編集')
  write(join(a,config),original)
  assert.deepEqual(snapshot(root),before)
})

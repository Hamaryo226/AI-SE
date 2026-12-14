import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,relative} from 'node:path'
import {spawnSync} from 'node:child_process'
import {base,deploy,direct,doctor,fleet,release} from '../src/distribution.mjs'
import {digest} from '../src/policy.mjs'

const settings='.codex/hooks.json'
const ledger='.ai-se/state/release.json'
const original='{"hooks":{},"personal":"個人設定"}\r\n'
function save(path,body) {
  fs.mkdirSync(dirname(path),{recursive:true})
  fs.writeFileSync(path,body,{flag:'wx'})
}
function workspace(t){
  const tmp=fs.mkdtempDisposableSync(join(tmpdir(),'配布の検証 事例-'))
  t.after(()=>tmp.remove())
  const root=fs.realpathSync(tmp.path)
  const dirs=['先行','後続'].map(name=>join(root,name))
  for(const dir of dirs)fs.mkdirSync(dir)
  const spec={version:release,operation:'install',targets:dirs.map(dir=>({dir,products:['codex']}))}
  return {root,dirs,spec}
}
function snapshot(dir){
  const result={}
  for(const item of fs.readdirSync(dir,{recursive:true,withFileTypes:true})){
    if(item.isDirectory())continue
    const name=join(item.parentPath,item.name)
    result[relative(dir,name)]=[digest(fs.readFileSync(name)),fs.statSync(name).mode]
  }
  return result
}
function finalFault(t,dir,callback){
  const originalRename=fs.renameSync
  let reached=false
  t.mock.method(fs,'renameSync',(from,to)=>{
    if(!reached&&to===join(dir,ledger)){
      reached=true
      callback()
      throw Error('後続先の書込み失敗')
    }
    return originalRename(from,to)
  })
  return ()=>assert.equal(reached,true)
}

test('A08 一括配布時に既存設定内の長い整数・小数・指数を丸めず保持する',t=>{
  const {root,dirs:[a,b],spec}=workspace(t)
  save(join(a,settings),original)
  const existing=join(b,'.claude/settings.json')
  const body='{"preferences":[9007199254740993,0.1234567890123456789,1e400,1e-400],"hooks":{}}'
  save(existing,body)
  spec.targets[1].products=['claude']
  const before=snapshot(root)
  fleet(spec,true)
  const after=fs.readFileSync(existing,'utf8')
  assert.match(after,/\[\s*9007199254740993,\s*0\.1234567890123456789,\s*1e400,\s*1e-400\s*\]/)
  fleet({...spec,operation:'uninstall'},true)
  assert.deepEqual(snapshot(root),before)
})

test('A08 小数表記を正規化していた旧版の台帳を診断・更新・旧版復帰・解除できる',t=>{
  const {dirs:[a]}=workspace(t)
  const body='{"custom":1.0,"hooks":{}}\r\n'
  const file=join(a,settings)
  const index=join(a,ledger)
  save(file,body)
  const run=op=>deploy(op,a,['codex'],true)
  run('install')
  // Reproduce the 0.14.0 merge and its recovery digest without importing an external ZIP.
  const prior=JSON.stringify(JSON.parse(fs.readFileSync(file,'utf8')),null,2)+'\n'
  fs.writeFileSync(file,prior)
  const record=JSON.parse(fs.readFileSync(index,'utf8'))
  record.version='0.14.0'
  record.files[settings]=digest(prior)
  record.recoveryHash=digest(JSON.stringify([record.version,record.products,record.files,record.original,null]))
  fs.writeFileSync(index,JSON.stringify(record,null,2)+'\n')
  assert.equal(doctor(a).filesMatch,true)
  run('update')
  assert.equal(doctor(a).version,release)
  run('rollback')
  assert.equal(doctor(a).version,'0.14.0')
  assert.equal(fs.readFileSync(file,'utf8'),prior)
  run('rollback')
  run('uninstall')
  assert.equal(fs.readFileSync(file,'utf8'),body)
})

test('A08 Copilotの既存設定の版1.0を保持し、丸めると1になる異なる版は拒否',t=>{
  const {dirs:[a,b]}=workspace(t)
  const path=dir=>join(dir,'.github/hooks/ai-se.json')
  const body='{"version":1.0,"hooks":{}}'
  save(path(a),body)
  save(path(b),'{"version":1.00000000000000001,"hooks":{}}')
  deploy('install',a,['copilot'],true)
  assert.match(fs.readFileSync(path(a),'utf8'),/"version"\s*:\s*1\.0,/)
  deploy('uninstall',a,['copilot'],true)
  assert.equal(fs.readFileSync(path(a),'utf8'),body)
  const before=snapshot(b)
  assert.throws(()=>deploy('install',b,['copilot'],true),/版/)
  assert.deepEqual(snapshot(b),before)
})

test('A08 先行先の設定保護を確認し、Unixでは復元が権限を広げない',t=>{
  // Windows ACLs are outside the Unix mode-bit contract.
  const {dirs:[a,b],spec}=workspace(t)
  const file=join(a,settings)
  save(file,original)
  const unix=process.platform!=='win32'
  if(unix)fs.chmodSync(file,0o644)
  const check=finalFault(t,b,()=>unix?fs.chmodSync(file,0o600):fs.writeFileSync(file,'{"private":true}'))
  assert.throws(()=>fleet(spec,true))
  check()
  if(unix)assert.equal(fs.statSync(file).mode&0o777,0o600)
  else assert.equal(fs.readFileSync(file,'utf8'),'{"private":true}')
  assert.deepEqual(snapshot(b),{})
})

test('A08 単体導入で既存設定の置換直後に属性取得が失敗しても、原本を復元するか未完了を明示',t=>{
  const {dirs:[a]}=workspace(t)
  const file=join(a,settings)
  save(file,original)
  const before=snapshot(a)
  const rename=fs.renameSync,stat=fs.statSync
  let placed=false,failed=false
  t.mock.method(fs,'renameSync',(from,to)=>{
    rename(from,to)
    if(to===file)placed=true
  })
  t.mock.method(fs,'statSync',(path,...args)=>{
    if(placed&&path===file&&!failed){
      failed=true
      throw Error('属性の読込み失敗')
    }
    return stat(path,...args)
  })
  let error
  try {deploy('install',a,['codex'],true)} catch(cause){error=cause}
  assert.ok(placed&&failed&&error)
  if(fs.readFileSync(file,'utf8')!==original)assert.match(error.message,/自動復元未完了.*hooks.json/)
  else assert.deepEqual(snapshot(a),before)
})

test('A08 後続先の失敗で別の処理に変わったロックを削除せず解除未完了を通知',t=>{
  const {dirs:[a,b],spec}=workspace(t)
  const lock=join(a,'.ai-se/deploy.lock')
  const check=finalFault(t,b,()=>{
    fs.unlinkSync(lock)
    save(lock,'次の処理')
  })
  assert.throws(()=>fleet(spec,true),/ロック解除未完了/)
  check()
  assert.equal(fs.readFileSync(lock,'utf8'),'次の処理')
  assert.equal(fs.existsSync(join(b,'.ai-se/deploy.lock')),false)
})

test('A08 直接配置の最後の書込で失敗しても、既存の同一内容と管理外の資料は維持',t=>{
  const {dirs:[a]}=workspace(t)
  const skill='skills/ai-se-impact/SKILL.md'
  save(join(a,'.agents',skill),fs.readFileSync(join(base,skill)))
  save(join(a,'引継ぎ資料.txt'),'利用者が保管')
  const before=snapshot(a)
  const expected=direct(a,['codex'])
  const rename=fs.renameSync
  let count=0
  t.mock.method(fs,'renameSync',(from,to)=>{
    if(to===join(a,settings))throw Error('設定の書込み失敗')
    count++
    return rename(from,to)
  })
  assert.throws(()=>direct(a,['codex'],{expected,apply:true}),/設定の書込み失敗/)
  assert.ok(count>0)
  assert.deepEqual(snapshot(a),before)
})

test('A08 直接解除中の欠落で削除済みファイルを復元し、再試行は管理外原本だけ残す',t=>{
  const {dirs:[a]}=workspace(t)
  save(join(a,'.codex/保管.txt'),'原本')
  const before=snapshot(a)
  const expected=direct(a,['codex'])
  direct(a,['codex'],{expected,apply:true})
  const installed=snapshot(a)
  const remove=()=>direct(a,['codex'],{expected,remove:true,apply:true})
  const unlink=fs.unlinkSync
  let fail=true
  t.mock.method(fs,'unlinkSync',path=>{
    if(fail&&path===join(a,settings)){
      fail=false
      throw Error('設定を削除できない')
    }
    return unlink(path)
  })
  assert.throws(remove,/設定を削除できない/)
  assert.deepEqual(snapshot(a),installed)
  remove()
  assert.deepEqual(snapshot(a),before)
})

test('A08 一括CLIが失敗を返すとき成功配列も変更も残らず、失敗理由に設定本文を含めない',t=>{
  const {root,dirs:[a,b],spec}=workspace(t)
  save(join(a,settings),original)
  save(join(b,settings),'{"hooks":{},"hooks":{"fixture":"対象外の本文"}}')
  const file=join(root,'配布先一覧.json')
  save(file,JSON.stringify(spec))
  const before=snapshot(root)
  const result=spawnSync(process.execPath,[join(base,'ai-se.mjs'),'fleet',file,'--apply'],{encoding:'utf8'})
  assert.equal(result.status,1)
  assert.equal(result.stdout,'')
  assert.ok(result.stderr.trim()&&!result.stderr.includes('対象外の本文'))
  assert.deepEqual(snapshot(root),before)
})

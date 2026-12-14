import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {cpSync,mkdtempDisposableSync,unlinkSync,writeFileSync} from 'node:fs'
import {inspectDependencies} from '../src/dependencies.mjs'
import {checkRequest} from '../src/approval.mjs'
import {read} from '../src/policy.mjs'

const example=join(import.meta.dirname,'../examples/dependencies')
const parent='node_modules/@demo/format'
const child='node_modules/digits'
function fixture(t) {
  const tmp=mkdtempDisposableSync(join(tmpdir(),'依存 照合-'))
  t.after(()=>tmp.remove())
  cpSync(example,tmp.path,{recursive:true})
  const dir=join(tmp.path,'npm')
  const catalog=join(tmp.path,'catalog.json')
  const resolved=join(tmp.path,'maven.json')
  const lock=join(dir,'package-lock.json')
  const manifest=join(dir,'package.json')
  const policy=join(dir,'.ai-se/policies/project.json')
  const run=(maven=false)=>inspectDependencies(dir,catalog,maven?resolved:undefined)
  return {dir,catalog,resolved,lock,manifest,policy,run}
}
const save=(file,data)=>writeFileSync(file,JSON.stringify(data))
function blocked(report,code) {
  assert.equal(report.matched,false)
  assert.equal(report.installationApproved,false)
  assert.equal(report.request,null)
  assert.ok(report.findings.some(v=>v.code===code),code)
  assert.doesNotMatch(JSON.stringify(report),/SECRET|mirror\.invalid|\.tgz/)
}

test('A05 直接・推移依存の照合後も両方式で人間の承認待ち',t=>{
  const {dir,run}=fixture(t)
  for(const maven of [false,true]){
    const report=run(maven)
    assert.deepEqual(report,run(maven))
    assert.equal(report.matched,true)
    assert.equal(report.installationApproved,false)
    assert.deepEqual(report.packages.map(p=>p.direct),[true,false])
    assert.deepEqual(report.packages.map(p=>p.id),report.request.dependencies)
    assert.equal(report.request.target,report.packages[0].id)
    assert.equal(report.request.scope,report.scope)
    assert.equal(report.request.revision,report.revision)
    assert.equal(checkRequest(dir,Buffer.from(JSON.stringify(report.request))).decision,'hold')
  }
})
test('A05 申請版は宣言・ロック・カタログ・適用規約・解決一覧に連動',t=>{
  const {manifest,lock,catalog,policy,resolved,run}=fixture(t)
  for(const file of [manifest,lock,catalog,resolved,policy]){
    const before=run(file===resolved)
    save(file,file===policy?{parallel:'off'}:read(file))
    const after=run(file===resolved)
    assert.equal(after.matched,true)
    assert.notEqual(after.revision,before.revision)
  }
})
test('A05 推移依存の欠落、宣言ごとの削除、到達不能、版の差異を検出',t=>{
  const {lock,manifest,run}=fixture(t)
  const original=read(lock)
  for(const [code,edit] of [
    ['dependency-missing',p=>delete p[child]],
    ['requires-mismatch',p=>{delete p[parent].dependencies;delete p[child]}],
    ['unreachable',p=>delete p[parent].dependencies],
    ['version-mismatch',p=>p[parent].dependencies.digits='^1.0.0'],
    ['version-not-pinned',p=>p[child].version='latest'],
    ['root-mismatch',p=>delete p[''].dependencies],
    ['unsupported-entry',p=>p[parent].link=true],
    ['not-in-catalog',p=>p[child].version='2.1.1']
  ]){
    const data=structuredClone(original)
    edit(data.packages)
    save(lock,data)
    blocked(run(),code)
  }
  const data=read(manifest)
  data.dependencies['@demo/format']='^1.0.0'
  save(manifest,data)
  blocked(run(),'direct-not-pinned')
  unlinkSync(lock)
  blocked(run(),'lock-missing')
})
test('A05 スコープ付きパッケージ直下の解決と開発用の直接依存',t=>{
  const {lock,manifest,run}=fixture(t)
  const data=read(lock)
  const root=read(manifest)
  for(const obj of [data.packages[''],root]){
    obj.devDependencies=obj.dependencies
    delete obj.dependencies
  }
  data.packages[parent+'/'+child]=data.packages[child]
  delete data.packages[child]
  save(lock,data)
  save(manifest,root)
  assert.equal(run().matched,true)
  data.packages[parent+'/'+child].version='2.2.1'
  data.packages[child]=read(join(example,'npm/package-lock.json')).packages[child]
  save(lock,data)
  blocked(run(),'requires-mismatch')
})
test('A05 取得先・ハッシュ・ライセンス・インストール処理を検査し入力を秘匿',t=>{
  const {lock,manifest,catalog,run}=fixture(t)
  const original=read(lock)
  for(const [code,change] of [
    ['source-mismatch',{resolved:'https://user:SECRET@mirror.invalid/path'}],
    ['source-mismatch',{resolved:'https://mirror.invalid/path?key=SECRET'}],
    ['source-mismatch',{resolved:'https://other.invalid/pkg.tgz'}],
    ['integrity-mismatch',{integrity:original.packages[parent].integrity}],
    ['integrity-mismatch',{integrity:undefined}],
    ['license-mismatch',{license:'SECRET'}],
    ['install-script',{hasInstallScript:true}],
    ['install-script',{scripts:{postinstall:'SECRET'}}]
  ]){
    const data=structuredClone(original)
    Object.assign(data.packages[child],change)
    save(lock,data)
    blocked(run(),code)
  }
  save(lock,original)
  save(manifest,{...read(manifest),scripts:{prepare:'SECRET'}})
  blocked(run(),'root-install-script')
  writeFileSync(catalog,'{"SECRET":')
  blocked(run(),'input-invalid')
})
test('A05 適用規約での許可、カタログ登録、競合の有無をすべて要求',t=>{
  const {policy,catalog,run}=fixture(t)
  save(policy,{packages:['@demo/format@1.0.0']})
  blocked(run(),'policy-denied')
  save(policy,{packages:[...read(catalog).packages.map(p=>p.id),'extra@1.0.0']})
  blocked(run(),'policy-conflict')
  unlinkSync(policy)
  const data=read(catalog)
  data.packages.push(data.packages[0])
  save(catalog,data)
  blocked(run(),'catalog-invalid')
  data.packages.pop()
  data.packages.splice(1,1)
  save(catalog,data)
  blocked(run(),'not-in-catalog')
})
test('A05 Mavenは解決済み一覧の依存先欠落・重複・偽の取得先を保留',t=>{
  const {resolved,run}=fixture(t)
  const original=read(resolved)
  for(const [code,edit] of [
    ['dependency-missing',p=>p.pop()],
    ['resolved-entry-invalid',p=>p.push(p[0])],
    ['source-mismatch',p=>p[1].resolved='file:SECRET'],
    ['requires-mismatch',p=>p[0].requires=[]]
  ]){
    const data=structuredClone(original)
    edit(data.packages)
    save(resolved,data)
    blocked(run(true),code)
  }
})
test('A05 CLIは一致で終了0、欠落時は終了2で自動取得せず申請案を出さない',t=>{
  const {dir,catalog,resolved,lock}=fixture(t)
  const cli=(...extra)=>spawnSync(process.execPath,
    [join(import.meta.dirname,'../ai-se.mjs'),'dependencies',dir,catalog,...extra],{encoding:'utf8'})
  for(const args of [[],[resolved]]){
    const result=cli(...args)
    assert.equal(result.status,0)
    assert.equal(JSON.parse(result.stdout).installationApproved,false)
  }
  unlinkSync(lock)
  const result=cli()
  assert.equal(result.status,2)
  assert.equal(result.stderr,'')
  blocked(JSON.parse(result.stdout),'lock-missing')
  assert.throws(()=>read(lock),{code:'ENOENT'})
})

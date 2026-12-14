import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import * as fs from 'node:fs'
import {verifyCache} from '../src/cache.mjs'
import {digest,read} from '../src/policy.mjs'

const source=join(import.meta.dirname,'../examples/dependencies')
const cli=(...args)=>spawnSync(process.execPath,[join(import.meta.dirname,'../ai-se.mjs'),...args],{encoding:'utf8'})
function fixture(t,maven=false){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'保管 確認-'))
  t.after(()=>temp.remove())
  const root=fs.realpathSync(temp.path)
  fs.cpSync(source,root,{recursive:true})
  const dir=join(root,'npm')
  const cache=join(root,'cache',maven?'maven':'npm')
  const catalog=join(root,'catalog.json')
  const resolved=maven?[join(root,'maven.json')]:[]
  const child=join(cache,digest(maven?'test.demo:util@1.1.0':'digits@2.1.0')+'.txt')
  const run=(path=cache)=>verifyCache(dir,catalog,path,...resolved)
  return {root,dir,cache,catalog,resolved,child,run}
}
function blocked(report,code,index=0) {
  assert.equal(report.matched,false)
  assert.equal(report.installationApproved,false)
  assert.equal(report.requestFingerprint,null)
  assert.ok(report.findings.some(row=>row.code===code&&row.index===index),code)
  assert.doesNotMatch(JSON.stringify(report),/SECRET|\.txt|mirror\.invalid|synthetic-/)
}

test('A05 合成キャッシュの照合結果と申請原文の指紋が両方式で一致し承認は保留',t=>{
  for(const maven of [false,true]){
    const {root,dir,catalog,resolved,run}=fixture(t,maven)
    const result=run()
    assert.equal(result.expected,2)
    assert.equal(result.verified,2)
    assert.equal(result.matched,true)
    assert.equal(result.installationApproved,false)
    assert.deepEqual(result.findings,[])
    const file=join(root,'request.json')
    const request=cli('request','dependencies',dir,catalog,file,...resolved)
    assert.equal(request.status,0,request.stderr)
    assert.equal(JSON.parse(request.stdout).fingerprint,result.requestFingerprint)
    assert.equal(digest(fs.readFileSync(file)),result.requestFingerprint)
    assert.equal(read(file).revision,result.revision)
  }
})
test('A05 キャッシュの推移依存欠落・内容差替えを検出し再取得しない',t=>{
  for(const maven of [false,true]){
    const {child,run}=fixture(t,maven)
    fs.writeFileSync(child,'SECRET')
    blocked(run(),'cache-integrity-mismatch',2)
    fs.unlinkSync(child)
    blocked(run(),'cache-missing',2)
    assert.equal(fs.existsSync(child),false)
    fs.mkdirSync(child)
    blocked(run(),'cache-invalid',2)
  }
})
test('A05 余分なファイル・別方式のキャッシュ・存在しない保管場所を拒否',t=>{
  const {root,cache,run}=fixture(t)
  fs.writeFileSync(join(cache,'SECRET.txt'),'SECRET')
  blocked(run(),'cache-extra')
  blocked(run(join(root,'cache/maven')),'cache-missing',1)
  blocked(run(join(root,'SECRET')),'cache-missing')
})
test('A05 キャッシュのハードリンク・ディレクトリリンクを拒否',t=>{
  const {root,child,cache,run}=fixture(t)
  const alias=join(root,'SECRET')
  fs.linkSync(child,alias)
  blocked(run(),'cache-link',2)
  fs.unlinkSync(alias)
  fs.symlinkSync(cache,alias,'junction')
  blocked(run(alias),'cache-link')
  if(process.platform!=='win32'){
    const real=join(root,'original')
    fs.renameSync(child,real)
    fs.symlinkSync(real,child)
    blocked(run(),'cache-link',2)
  }
})
test('A05 実体が正しくても規約で拒否された場合はキャッシュ検査を開始しない',t=>{
  const {dir,run}=fixture(t)
  fs.writeFileSync(join(dir,'.ai-se/policies/project.json'),'{"packages":[]}')
  const result=run()
  blocked(result,'policy-denied',1)
  assert.equal(result.verified,0)
})
test('A05 CLIのキャッシュ検査は両方式で一致時のみ終了0、余分な項目は終了2',t=>{
  for(const maven of [false,true]){
    const {dir,catalog,cache,resolved,run}=fixture(t,maven)
    const verify=()=>cli('verify-cache',dir,catalog,cache,...resolved)
    const ok=verify()
    assert.equal(ok.status,0,ok.stderr)
    assert.deepEqual(JSON.parse(ok.stdout),run())
    fs.mkdirSync(join(cache,'SECRET'))
    const denied=verify()
    assert.equal(denied.status,2)
    assert.equal(denied.stderr,'')
    blocked(JSON.parse(denied.stdout),'cache-extra')
  }
})

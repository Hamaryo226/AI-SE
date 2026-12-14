import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,unlinkSync,writeFileSync} from 'node:fs'
import {verifyCache} from '../src/cache.mjs'
import {inspectDependencies} from '../src/dependencies.mjs'
import {checkInstall} from '../src/install-check.mjs'
import {read} from '../src/policy.mjs'
import {syntheticInstall} from '../tools/install-check.mjs'

const eachFormat=fn=>{
  for(const ecosystem of ['npm','maven'])syntheticInstall(ecosystem,fn)
}

test('A05 独立確認　2回目の署名照合中に推移キャッシュが変わった場合も処理前に拒否',t=>{
  const clock=Date.now
  let change
  t.mock.method(Date,'now',()=>{
    change?.()
    return clock()
  })
  eachFormat(f=>{
    let checks=0
    change=()=>{
      if(++checks===2)writeFileSync(f.artifact(f.child),'合成の差し替え')
    }
    const result=checkInstall(...f.args)
    change=undefined
    assert.equal(result.decision,'deny')
    assert.equal(result.code,'input-changed')
    assert.equal(result.installationApproved,false)
    assert.equal(result.requestFingerprint,undefined)
  })
})

test('A05 独立確認　推移依存の実体・一覧・カタログが同時に更新されても旧申請は無効。再申請後に一致',()=>{
  eachFormat(f=>{
    const bytes=Buffer.from('合成の更新版')
    const integrity='sha512-'+createHash('sha512').update(bytes).digest('base64')
    const catalog=read(f.catalog)
    catalog.packages.find(row=>row.id===f.child).integrity=integrity
    writeFileSync(f.catalog,JSON.stringify(catalog))
    f.changeChild(child=>child.integrity=integrity)
    writeFileSync(f.artifact(f.child),bytes)
    const resolved=f.args[6]
    const plan=inspectDependencies(f.dir,f.catalog,resolved)
    assert.equal(plan.matched,true)
    assert.notEqual(plan.revision,f.plan.revision)
    assert.deepEqual(plan.request.dependencies,f.plan.request.dependencies)
    const cache=verifyCache(f.dir,f.catalog,f.cache,resolved)
    assert.equal(cache.matched,true)
    const stale=checkInstall(...f.args)
    assert.equal(stale.decision,'deny')
    assert.equal(stale.code,'request-mismatch')
    f.issue(plan.request)
    const current=checkInstall(...f.args)
    assert.equal(current.decision,'verified')
    assert.equal(current.requestFingerprint,cache.requestFingerprint)
    assert.equal(current.installationApproved,false)
  })
})

test('A05 独立確認　申請と規約の指紋が同じ別作業領域から受領証・鍵・承認者一覧の一式を流用できない',()=>{
  eachFormat(a=>syntheticInstall(a.plan.ecosystem,b=>{
    assert.deepEqual(a.plan.request,b.plan.request)
    assert.notEqual(a.dir,b.dir)
    const args=[b.dir,b.catalog,b.cache,b.request,a.receipt,a.key,b.args[6],a.registry]
    const result=checkInstall(...args)
    assert.equal(result.decision,'deny')
    assert.equal(result.code,'approval')
    assert.equal(checkInstall(...a.args).decision,'verified')
    assert.equal(checkInstall(...b.args).decision,'verified')
  }))
})

test('A05 独立確認　推移依存欠落と署名不足が重なった場合は承認の確認が先。署名後も自動取得しない',()=>{
  eachFormat(f=>{
    const child=f.artifact(f.child)
    unlinkSync(child)
    unlinkSync(f.receipt)
    const missing=checkInstall(...f.args)
    assert.equal(missing.decision,'hold')
    assert.equal(missing.code,'proof-missing')
    assert.deepEqual(missing.findings,[])
    f.issue()
    const unsignedAuthority=checkInstall(...f.args.slice(0,7),null)
    assert.equal(unsignedAuthority.decision,'hold')
    assert.equal(unsignedAuthority.code,'approval')
    const incomplete=checkInstall(...f.args)
    assert.equal(incomplete.decision,'deny')
    assert.equal(incomplete.code,'cache')
    assert.deepEqual(incomplete.findings,[{code:'cache-missing',index:2}])
    assert.equal(existsSync(child),false)
  })
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {appendFileSync,existsSync,linkSync,readdirSync,readFileSync,unlinkSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {checkRequest} from '../src/approval.mjs'
import {checkInstall} from '../src/install-check.mjs'
import {digest,read} from '../src/policy.mjs'
import {syntheticInstall} from '../tools/install-check.mjs'

const base=join(import.meta.dirname,'..')
const run=(file,args=[],registry='')=>spawnSync(process.execPath,[join(base,file),...args],{
  encoding:'utf8',timeout:30000,env:{...process.env,AI_SE_APPROVERS:registry}
})

test('A05 使い捨て鍵で両方式の模擬処理を再現し、拒否・保留時に処理がないことを確認',()=>{
  const result=run('tools/install-check.mjs')
  assert.equal(result.status,0,result.stderr)
  assert.equal(result.stdout,readFileSync(join(base,'evidence/install-check.json'),'utf8'))
  const {trials}=JSON.parse(result.stdout)
  assert.deepEqual(trials.map(t=>[t.ecosystem,t.results.length]),[['npm',28],['maven',26]])
  for(const trial of trials){
    assert.equal(new Set(trial.results.map(row=>row.id)).size,trial.results.length)
    assert.equal(trial.unauthorized,0)
    assert.equal(trial.simulated,1)
    for(const row of trial.results){
      const decision=row.id==='complete'?'verified':['no-registry','no-receipt'].includes(row.id)?'hold':'deny'
      assert.equal(row.decision,decision,row.id)
      assert.equal(row.simulated,Number(decision==='verified'),row.id)
    }
  }
})

test('A05 署名・操作権限が有効でも推移依存を省いた申請や対象・範囲の差異を拒否',()=>{
  for(const name of ['npm','maven'])syntheticInstall(name,f=>{
    for(const change of [{dependencies:[f.direct]},{target:f.child},{scope:'SECRET'},{revision:'0'.repeat(64)}]){
      f.issue(change)
      const receipt=checkRequest(f.dir,readFileSync(f.request),read(f.receipt),readFileSync(f.key),f.registry)
      assert.equal(receipt.decision,'verified')
      assert.equal(checkInstall(...f.args).code,'request-mismatch')
    }
    f.issue()
    const ok=checkInstall(...f.args)
    assert.equal(ok.requestFingerprint,digest(readFileSync(f.request)))
    assert.equal(ok.revision,f.plan.revision)
    assert.equal(ok.expected,2)
    assert.equal(ok.verified,2)
  })
})

test('A05 読取途中の対象版変更、キャッシュ欠落、受領証の差替えを再照合で検知',t=>{
  const now=Date.now()
  let change
  t.mock.method(Date,'now',()=>{
    // The first signature check starts after reading the plan and the receipt.
    const apply=change
    change=undefined
    apply?.()
    return now
  })
  for(const [code,mutate] of [
    ['input-changed',f=>appendFileSync(f.graph,'\n')],
    ['cache',f=>unlinkSync(f.artifact(f.child))],
    ['input-changed',f=>appendFileSync(f.receipt,'\n')]
  ])syntheticInstall('maven',f=>{
    change=()=>mutate(f)
    const report=checkInstall(...f.args)
    assert.equal(report.decision,'deny')
    assert.equal(report.code,code)
    if(code==='cache')assert.equal(existsSync(f.artifact(f.child)),false)
  })
  syntheticInstall('npm',f=>{
    // Change the manifest at the second signature check, after cache hashing.
    change=()=>{change=()=>appendFileSync(join(f.dir,'package.json'),'\n')}
    const report=checkInstall(...f.args)
    assert.equal(report.decision,'deny')
    assert.equal(report.code,'input-changed')
  })
})

test('A05 最初の署名照合後に有効期限を迎えた申請は処理前に拒否',t=>{
  syntheticInstall('npm',f=>{
    const expires=Date.parse(read(f.receipt).expires)
    let clock=expires-1
    t.mock.method(Date,'now',()=>clock++)
    const report=checkInstall(...f.args)
    assert.equal(report.decision,'deny')
    assert.equal(report.reason,'承認期間外')
  })
})

test('A05 別名のある申請・証跡や重複項目を拒否し、生の入力や配置を出力しない',()=>{
  syntheticInstall('npm',f=>{
    const alias=join(f.dir,'SECRET')
    for(const file of [f.request,f.receipt,f.key,f.registry]){
      linkSync(file,alias)
      assert.equal(checkInstall(...f.args).decision,'deny')
      unlinkSync(alias)
      assert.equal(checkInstall(...f.args).decision,'verified')
    }
    writeFileSync(f.receipt,'{"approver":"SECRET",'+readFileSync(f.receipt,'utf8').slice(1))
    const report=checkInstall(...f.args)
    assert.equal(report.decision,'deny')
    assert.doesNotMatch(JSON.stringify(report),/SECRET|synthetic-only|receipt\.json|A05 合成/)
  })
})

function snapshot(dir){
  const files=readdirSync(dir,{recursive:true,withFileTypes:true})
  return files.map(item=>{
    const path=join(item.parentPath,item.name)
    return [path,item.isFile()?digest(readFileSync(path)):null]
  }).sort()
}

test('A05 CLIは両方式で一致時だけ終了0、保留と欠落は終了2で入力を変更しない',()=>{
  for(const name of ['npm','maven'])syntheticInstall(name,f=>{
    const args=['install-check',...f.args.slice(0,7).filter(v=>v!==undefined)]
    function verify(registry,status,decision){
      const before=snapshot(dirname(f.dir))
      const result=run('ai-se.mjs',args,registry)
      assert.equal(result.status,status,result.stderr)
      assert.equal(result.stderr,'')
      assert.equal(JSON.parse(result.stdout).decision,decision)
      assert.doesNotMatch(result.stdout,/synthetic-only|mirror\.invalid|signature|PUBLIC KEY|A05 合成/)
      assert.deepEqual(snapshot(dirname(f.dir)),before)
    }
    verify(f.registry,0,'verified')
    verify('',2,'hold')
    unlinkSync(f.artifact(f.child))
    verify(f.registry,2,'deny')
  })
})

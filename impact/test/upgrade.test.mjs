import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {base,deploy,doctor,release} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {combinations} from '../tools/deploy.mjs'

const policy='.ai-se/runtime/policy.mjs'
const impact=['skills/ai-se-impact/SKILL.md','skills/ai-se-impact/references/classification.md']
function checkReplacements(t,replacements){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'合成台帳-'))
  t.after(()=>temp.remove())
  const dir=fs.realpathSync(temp.path)
  const ledger=join(dir,'.ai-se/state/release.json')
  const backup=join(dir,'.ai-se/state/previous.json')
  const apply=op=>deploy(op,dir,undefined,true)
  apply('install')
  // Synthetic state. The separate ZIP exercise runs the previous installer.
  const old=read(ledger)
  const latest={...old.files}
  old.version='0.16.17'
  for(const key of replacements){
    const file=join(dir,key)
    fs.appendFileSync(file,'\n// 旧版の代用\n')
    old.files[key]=digest(fs.readFileSync(file))
  }
  old.recoveryHash=digest(JSON.stringify([old.version,old.products,old.files,old.original,null]))
  fs.writeFileSync(ledger,JSON.stringify(old))
  assert.ok(doctor(dir).filesMatch)
  const rename=t.mock.method(fs,'renameSync')
  for(const [action,current,previous] of [
    ['update',release,old.version],['rollback',old.version,release],['rollback',release,old.version]
  ]){
    rename.mock.resetCalls()
    apply(action)
    const expected=[...replacements.map(key=>join(dir,key)),backup,ledger]
    assert.deepEqual(rename.mock.calls.map(c=>c.arguments[1]),expected)
    assert.equal(read(backup).record.version,previous)
    assert.equal(doctor(dir).version,current)
    assert.ok(doctor(dir).filesMatch)
    assert.deepEqual(read(ledger).files,current===release?latest:old.files)
    if(current===release){
      assert.deepEqual(apply('update').changes,[])
      assert.equal(rename.mock.callCount(),expected.length)
    }
  }
}

test('A08 同じ配布内容の合成旧版から更新・復帰するときは台帳と控えだけを置換',t=>checkReplacements(t,[]))
test('A08 規約実装だけが異なる合成旧版から更新・復帰するときは規約実装と台帳・控えだけを置換',t=>checkReplacements(t,[policy]))
test('A08 3製品併設の合成旧版で影響調査の本文・分類資料と台帳・控えだけを置換',t=>
  checkReplacements(t,['.agents/','.claude/'].flatMap(prefix=>impact.map(key=>prefix+key))))

test('A08 旧版と同じファイル名でも未登録の内容は展開前に拒否',t=>{
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'旧版照合-'))
  t.after(()=>temp.remove())
  const file=join(temp.path,'AI-SE-0.16.17-preview.zip')
  fs.writeFileSync(file,'invalid')
  const result=spawnSync(process.execPath,['tools/upgrade.mjs',file],{cwd:base,encoding:'utf8'})
  assert.equal(result.status,1)
  assert.match(result.stderr,/指定された旧版ZIPと一致しません/)
  assert.equal(result.stdout,'')
})

test('A08 旧7版の保存記録で全7構成の変更数・編集拒否・故障復元を照合',()=>{
  const docs=fs.readFileSync(join(base,'docs/upgrade.md'),'utf8')
  const payload=read(join(base,'src/payload.json'))
  const policyChange={path:policy,from:'08c9092f44dab698d0e8e5ff57829999bd75b8e5d8603393619b391d715ab9a9',
    to:digest(fs.readFileSync(join(base,'src/policy.mjs')))}
  assert.notEqual(policyChange.from,policyChange.to)
  assert.equal(policyChange.to,payload['src/policy.mjs'])
  assert.equal(policyChange.to,'cfca449d33aa0a10ea5c108bcdaa70a7c3ac85fd7dcdc23c79570d9b25fa7ee1')
  const oldBodies={
    '0.15.0':'fa8f3b807d9b4522e87b415835ed2993854d48bb58d11918cc303c16597356d8',
    '0.16.5':'85d9e4d2eee6a34a0e6bbfb624a00cf3ebcc6647bda565f3f538bf6c8e974032'
  }
  const oldBody='e6924f2c08b5b5388784362736ffbb89883a9c66c1073a0aad7a316c7b500096'
  const classification='0f928bb3aa663c0c67b64ea4cc4d81047786915c62cfe0f1482f8a02598ea28f'
  for(const [previous,suffix,changed,edits,collisions,fleetEdits,fleetCollisions] of [
    ['0.15.0','',229,230,18,51,4],
    ['0.16.5','-165',73,104,0,23,0],
    ['0.16.9','-169',43,74,0,16,0],
    ['0.16.11','-1611',25,56,0,12,0],
    ['0.16.14','-1614',25,56,0,12,0],
    ['0.16.15','-1615',25,56,0,12,0],
    ['0.16.17','-1617',18,56,0,12,0]
  ]){
    const r=read(join(base,'evidence/upgrade'+suffix+'.json'))
    assert.equal(r.previous,previous)
    assert.equal(r.release,release)
    assert.match(r.archive,/^[a-f0-9]{64}$/)
    assert.ok(docs.includes('| v'+previous+' | `'+r.archive+'` |'))
    assert.deepEqual(r.combinations,combinations)
    assert.deepEqual(r.policyChange,previous==='0.16.17'?null:policyChange)
    const before=[oldBodies[previous]??oldBody,previous==='0.15.0'?null:classification]
    assert.deepEqual(r.impactChanges,impact.map((path,i)=>({path,from:before[i],to:payload[path]})))
    for(const {path,from,to} of r.impactChanges){
      assert.notEqual(from,to)
      assert.equal(to,digest(fs.readFileSync(join(base,path))))
    }
    assert.equal(r.matchedFreshInstalls,7)
    assert.equal(r.reviewedSkills,15)
    assert.equal(r.verifiedPayloadChanges,changed)
    assert.equal(r.verifiedStateChanges,14)
    for(const [local,last,count,fleetCount] of [
      [r.refusedLocalEdits,r.refusedFleetEdits,edits,fleetEdits],
      [r.refusedLocalCollisions,r.refusedFleetCollisions,collisions,fleetCollisions]
    ]){
      assert.deepEqual(local.map(c=>c.products),combinations)
      for(const {paths} of local)assert.deepEqual(paths,[...new Set(paths)].sort())
      assert.equal(local.flatMap(c=>c.paths).length,count)
      assert.deepEqual(last,local.at(-1).paths)
      assert.equal(last.length,fleetCount)
    }
    for(const [i,{paths,products}] of r.refusedLocalEdits.entries()){
      const required=[policy,'.ai-se/runtime/hook.mjs']
      if(products.includes('codex'))required.push('.codex/hooks.json','.codex/agents/ai-se-analyst.toml')
      if(products.includes('claude'))required.push('.claude/settings.json','.claude/agents/ai-se-analyst.md')
      if(products.includes('copilot'))required.push('.github/hooks/ai-se.json','.github/agents/ai-se-analyst.agent.md')
      for(const product of products){
        if(product==='copilot'&&products.length>1)continue
        const prefix={codex:'.agents/',claude:'.claude/',copilot:'.github/'}[product]
        for(const {path,from} of r.impactChanges){
          const probes=from===null?r.refusedLocalCollisions[i].paths:paths
          assert.ok(probes.includes(prefix+path),previous+' '+prefix+path)
        }
      }
      for(const path of required)assert.ok(paths.includes(path),previous+' '+path)
    }
    assert.deepEqual(r.lockedFleetChecks,['before-update','after-update'])
    assert.deepEqual(r.updateMethods,['fleet','single'])
    assert.deepEqual(r.interruptedFleet,{failure:'last-ledger-rename',restoredProjects:7,retry:true})
    assert.deepEqual([r.refusedEditChanges,r.refusedCollisionChanges,r.lockedFleetChanges],[0,0,0])
    assert.deepEqual([r.updateAndRollback,r.originalFilesRestored,r.productExecution],[true,true,false])
  }
})

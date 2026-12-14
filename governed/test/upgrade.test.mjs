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
function checkReplacements(t,replacePolicy){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'合成台帳-'))
  t.after(()=>temp.remove())
  const dir=fs.realpathSync(temp.path)
  const ledger=join(dir,'.ai-se/state/release.json')
  const backup=join(dir,'.ai-se/state/previous.json')
  const apply=op=>deploy(op,dir,undefined,true)
  apply('install')
  // Synthetic state. The separate ZIP exercise runs the previous installer.
  const old=read(ledger)
  const latest=old.files[policy]
  old.version='0.16.15'
  if(replacePolicy){
    const file=join(dir,policy)
    fs.appendFileSync(file,'\n// 旧版の代用\n')
    old.files[policy]=digest(fs.readFileSync(file))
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
    const expected=replacePolicy?[join(dir,policy),backup,ledger]:[backup,ledger]
    assert.deepEqual(rename.mock.calls.map(c=>c.arguments[1]),expected)
    assert.equal(read(backup).record.version,previous)
    assert.equal(doctor(dir).version,current)
    assert.ok(doctor(dir).filesMatch)
    assert.deepEqual(read(ledger).files,{...old.files,[policy]:current===release?latest:old.files[policy]})
    if(current===release){
      assert.deepEqual(apply('update').changes,[])
      assert.equal(rename.mock.callCount(),expected.length)
    }
  }
}

test('A08 同じ配布内容の合成旧版から更新・復帰するときは台帳と控えだけを置換',t=>checkReplacements(t,false))
test('A08 規約実装だけが異なる合成旧版から更新・復帰するときは規約実装と台帳・控えだけを置換',t=>checkReplacements(t,true))

test('A08 旧版と同じファイル名でも未登録の内容は展開前に拒否',t=>{
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'旧版照合-'))
  t.after(()=>temp.remove())
  const file=join(temp.path,'AI-SE-0.16.15-preview.zip')
  fs.writeFileSync(file,'invalid')
  const result=spawnSync(process.execPath,['tools/upgrade.mjs',file],{cwd:base,encoding:'utf8'})
  assert.equal(result.status,1)
  assert.match(result.stderr,/指定された旧版ZIPと一致しません/)
  assert.equal(result.stdout,'')
})

test('A08 旧6版の保存記録で全7構成の変更数・編集拒否・故障復元を照合',()=>{
  const docs=fs.readFileSync(join(base,'docs/upgrade.md'),'utf8')
  const policyChange={path:policy,from:'08c9092f44dab698d0e8e5ff57829999bd75b8e5d8603393619b391d715ab9a9',
    to:digest(fs.readFileSync(join(base,'src/policy.mjs')))}
  assert.notEqual(policyChange.from,policyChange.to)
  assert.equal(policyChange.to,read(join(base,'src/payload.json'))['src/policy.mjs'])
  for(const [previous,suffix,changed,edits,collisions,fleetEdits,fleetCollisions] of [
    ['0.15.0','',229,230,18,51,4],
    ['0.16.5','-165',64,95,0,21,0],
    ['0.16.9','-169',25,65,0,14,0],
    ['0.16.11','-1611',7,47,0,10,0],
    ['0.16.14','-1614',7,47,0,10,0],
    ['0.16.15','-1615',7,47,0,10,0]
  ]){
    const r=read(join(base,'evidence/upgrade'+suffix+'.json'))
    assert.equal(r.previous,previous)
    assert.equal(r.release,release)
    assert.match(r.archive,/^[a-f0-9]{64}$/)
    assert.ok(docs.includes('| v'+previous+' | `'+r.archive+'` |'))
    assert.deepEqual(r.combinations,combinations)
    assert.deepEqual(r.policyChange,policyChange)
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
    for(const {paths,products} of r.refusedLocalEdits){
      const required=[policy,'.ai-se/runtime/hook.mjs']
      if(products.includes('codex'))required.push('.codex/hooks.json','.codex/agents/ai-se-analyst.toml','.agents/skills/ai-se-impact/SKILL.md')
      if(products.includes('claude'))required.push('.claude/settings.json','.claude/agents/ai-se-analyst.md','.claude/skills/ai-se-impact/SKILL.md')
      if(products.includes('copilot')){
        required.push('.github/hooks/ai-se.json','.github/agents/ai-se-analyst.agent.md')
        if(products.length===1)required.push('.github/skills/ai-se-impact/SKILL.md')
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

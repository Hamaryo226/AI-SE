import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {base,deploy,doctor,release} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {combinations} from '../tools/deploy.mjs'

test('A08 同じ配布内容の旧版から更新・復帰するときは台帳と控えだけを置換',t=>{
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'版のみ変更-'))
  t.after(()=>temp.remove())
  const dir=fs.realpathSync(temp.path)
  const ledger=join(dir,'.ai-se/state/release.json')
  const backup=join(dir,'.ai-se/state/previous.json')
  const apply=op=>deploy(op,dir,undefined,true)
  apply('install')
  // Synthetic ledger only. The separate ZIP exercise runs the previous installer.
  const old=read(ledger)
  old.version='0.16.14'
  old.recoveryHash=digest(JSON.stringify([old.version,old.products,old.files,old.original,null]))
  fs.writeFileSync(ledger,JSON.stringify(old))
  assert.ok(doctor(dir).filesMatch)
  const rename=t.mock.method(fs,'renameSync')
  for(const [action,current,previous] of [
    ['update',release,old.version],['rollback',old.version,release],['rollback',release,old.version]
  ]){
    rename.mock.resetCalls()
    apply(action)
    assert.deepEqual(rename.mock.calls.map(c=>c.arguments[1]),[backup,ledger])
    assert.equal(read(backup).record.version,previous)
    assert.equal(doctor(dir).version,current)
    assert.ok(doctor(dir).filesMatch)
    assert.deepEqual(read(ledger).files,old.files)
    if(current===release){
      assert.deepEqual(apply('update').changes,[])
      assert.equal(rename.mock.callCount(),2)
    }
  }
})

test('A08 旧版と同じファイル名でも未登録の内容は展開前に拒否',t=>{
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'旧版照合-'))
  t.after(()=>temp.remove())
  const file=join(temp.path,'AI-SE-0.16.14-preview.zip')
  fs.writeFileSync(file,'invalid')
  const result=spawnSync(process.execPath,['tools/upgrade.mjs',file],{cwd:base,encoding:'utf8'})
  assert.equal(result.status,1)
  assert.match(result.stderr,/指定された旧版ZIPと一致しません/)
  assert.equal(result.stdout,'')
})

test('A08 旧5版の保存記録で全7構成の変更数・編集拒否・故障復元を照合',()=>{
  const docs=fs.readFileSync(join(base,'docs/upgrade.md'),'utf8')
  for(const [previous,suffix,changed,edits,collisions,fleetEdits,fleetCollisions] of [
    ['0.15.0','',222,204,18,46,4],
    ['0.16.5','-165',57,57,0,13,0],
    ['0.16.9','-169',18,18,0,4,0],
    ['0.16.11','-1611',0,47,0,10,0],
    ['0.16.14','-1614',0,47,0,10,0]
  ]){
    const r=read(join(base,'evidence/upgrade'+suffix+'.json'))
    assert.equal(r.previous,previous)
    assert.equal(r.release,release)
    assert.match(r.archive,/^[a-f0-9]{64}$/)
    assert.ok(docs.includes('| v'+previous+' | `'+r.archive+'` |'))
    assert.deepEqual(r.combinations,combinations)
    assert.equal(r.matchedFreshInstalls,7)
    assert.equal(r.verifiedPayloadChanges,changed)
    assert.equal(r.verifiedStateChanges,14)
    for(const [local,last,count,fleetCount] of [
      [r.refusedLocalEdits,r.refusedFleetEdits,edits,fleetEdits],
      [r.refusedLocalCollisions,r.refusedFleetCollisions,collisions,fleetCollisions]
    ]){
      assert.deepEqual(local.map(c=>c.products),combinations)
      assert.equal(local.flatMap(c=>c.paths).length,count)
      assert.deepEqual(last,local.at(-1).paths)
      assert.equal(last.length,fleetCount)
    }
    assert.deepEqual(r.interruptedFleet,{failure:'last-ledger-rename',restoredProjects:7,retry:true})
    assert.deepEqual([r.refusedEditChanges,r.refusedCollisionChanges,r.lockedFleetChanges],[0,0,0])
    assert.deepEqual([r.updateAndRollback,r.originalFilesRestored,r.productExecution],[true,true,false])
  }
})

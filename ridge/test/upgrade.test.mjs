import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {base,deploy,doctor,release} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {combinations} from '../tools/deploy.mjs'
import {archiveVersion,archiveVersions} from '../tools/upgrade.mjs'
import {bundleHash,skillFiles} from '../src/skill-review.mjs'

const policy='.ai-se/runtime/policy.mjs'
const factory='skills/ai-se-skill-factory/SKILL.md'
const migration='skills/ai-se-migration/SKILL.md'
const impact=['skills/ai-se-impact/SKILL.md','skills/ai-se-impact/references/classification.md']
function checkReplacements(t,replacements,version='0.16.17'){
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
  old.version=version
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

test('A08 同じ配布内容の合成v0.16.29から更新・復帰するときは台帳と控えだけを置換',t=>checkReplacements(t,[],'0.16.29'))
test('A08 規約実装だけが異なる合成旧版から更新・復帰するときは規約実装と台帳・控えだけを置換',t=>checkReplacements(t,[policy]))
test('A08 3製品併設の合成旧版で影響調査の本文・分類資料と台帳・控えだけを置換',t=>
  checkReplacements(t,['.agents/','.claude/'].flatMap(prefix=>impact.map(key=>prefix+key))))
test('A08 3製品併設の合成v0.16.19で移行の本文2点と台帳・控えだけを置換',t=>
  checkReplacements(t,['.agents/','.claude/'].map(prefix=>prefix+migration),'0.16.19'))
test('A08 3製品併設の合成v0.16.25でスキル作成の本文2点と台帳・控えだけを置換',t=>
  checkReplacements(t,['.agents/','.claude/'].map(prefix=>prefix+factory),'0.16.25'))

test('A08 旧版と同じファイル名でも未登録の内容は展開前に拒否',t=>{
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'旧版照合-'))
  t.after(()=>temp.remove())
  for(const version of archiveVersions){
    const file=join(temp.path,'AI-SE-'+version+'-preview.zip')
    fs.writeFileSync(file,'invalid')
    const result=spawnSync(process.execPath,['tools/upgrade.mjs',file],{cwd:base,encoding:'utf8'})
    assert.equal(result.status,1)
    assert.match(result.stderr,/指定された旧版ZIPと一致しません/)
    assert.equal(result.stdout,'')
  }
})

test('A08 旧10版の保存記録で全7構成の変更数・編集拒否・故障復元を照合',()=>{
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
  const priorMigration={
    '0.15.0':'51ac11e884907d95afcaec5abb40ea4ff312b6c61880f4b79a49b93898746da8',
    '0.16.5':'fcf41fc9fced0451ebc1aa7355cdc87044c8d40b089a12c59c265c668e20f1aa',
    '0.16.9':'c9d5db0b1648a7bc6e4be517ef1028bca6fbb6e6c7f32c7477236d05581f0069'
  }
  const priorCommon='9185331e26ab61153969536799f57871d3c8309c98dcd7bb41509fc1b25c89ca'
  const priorFactory={
    '0.15.0':'f81936b8c78b05513ba2d35b52944179bd263e80205a2a2ea7a6db6d2cadc648',
    '0.16.5':'8f86d8e59e537d9431583e268f529e6a0de4e78a48e82782301b272937811426',
    '0.16.9':'8f86d8e59e537d9431583e268f529e6a0de4e78a48e82782301b272937811426'
  }
  const commonFactory='e0648c1b965fbd9d922311f09c994549d085d84f2c4c68762cfbb268bf34cf7e'
  const priorBundles={
    '0.15.0':'2485f5519218d58c21024cdd1d6d9aa322c825fdb55d2448f25585aa8d184a7f',
    '0.16.5':'cda8e65a04a3fbb1ec99bc031e0f4acd9946ebb41b190790d50b73f736789363',
    '0.16.9':'8bf929873ad98a2a33e30fc1011fb7cde7958d3d2ee63de29fb60f73974b9bef'
  }
  const commonBundle='836c2f5db7e801542a1ba4158ae5f185fd716a7e583e68d56a41b326b86f32a2'
  const factoryBundle=read(join(base,'test/bundles.json'))['ai-se-skill-factory']
  assert.equal(payload[factory],'600497604a1a60ef0dba1a6b5dd59006afac02d926a9a84e4dbf96a9b0acd204')
  assert.equal(factoryBundle,'af8f53c0a1fcf43dce92cb04d54044ca08cd4db5dbdbc650519c272435f14ceb')
  assert.equal(factoryBundle,bundleHash(skillFiles(join(base,'skills/ai-se-skill-factory'))))
  // Freeze every product-specific path and both hashes, including the two state files.
  const planDigests={
    '0.15.0':'d5018e75b6593363b3433d53d5742a61d8573777db4ea48bd7424850419d63d7',
    '0.16.5':'0033573c9653f27f59db6c6cda1b65f2c19d57ce2745915861ab82f55ead361e',
    '0.16.9':'9ac88a260586bd642b5cd42674ab59ce3344f0cfda793c4f71f3927cebdaca40',
    '0.16.11':'61162a3703cffa649f59dd500bed91f894f191beafce26e9c656fe681cecbad8',
    '0.16.14':'19d7eb536db88738857874ffef621b4bca7336ac32bbb5d1e7074613e0b84a22',
    '0.16.15':'c083b1704ab0974aba0ccf47a376a94213d6aa7a1792ae49539f58e07825b464',
    '0.16.17':'55baaa9aae4eec1d414027cf70a50bc206153f5a7286e1a0a9e70b1fbbfcdc41',
    '0.16.19':'13b6f70ac8a671983804fb7c7547fb767895c8d26d9ad64f860ba54103665d0b',
    '0.16.25':'c50e0f2d68bc5a49a7a040daa492b97f7064de850f696b6f426b297bef1b4248',
    '0.16.29':'f96c6cb07c8fcfddeaa77da5012c54deefaf4d894f9cff963f677820ce0ae491'
  }
  const cases=[
    ['0.15.0','',229,230,18,51,4],
    ['0.16.5','-165',73,104,0,23,0],
    ['0.16.9','-169',43,74,0,16,0],
    ['0.16.11','-1611',43,74,0,16,0],
    ['0.16.14','-1614',43,74,0,16,0],
    ['0.16.15','-1615',43,74,0,16,0],
    ['0.16.17','-1617',36,74,0,16,0],
    ['0.16.19','-1619',18,74,0,16,0],
    ['0.16.25','-1625',9,74,0,16,0],
    ['0.16.29','-1629',0,74,0,16,0]
  ]
  assert.deepEqual(cases.map(([previous])=>previous),archiveVersions)
  for(const [previous,suffix,changed,edits,collisions,fleetEdits,fleetCollisions] of cases){
    const r=read(join(base,'evidence/upgrade'+suffix+'.json'))
    assert.equal(r.previous,previous)
    assert.equal(r.release,release)
    assert.match(r.archive,/^[a-f0-9]{64}$/)
    assert.equal(archiveVersion(r.archive),previous)
    assert.ok(docs.includes('| v'+previous+' | `'+r.archive+'` |'))
    assert.deepEqual(r.combinations,combinations)
    assert.deepEqual(r.policyChange,['0.16.17','0.16.19','0.16.25','0.16.29'].includes(previous)?null:policyChange)
    const before=[oldBodies[previous]??oldBody,previous==='0.15.0'?null:classification]
    const sameImpact=['0.16.19','0.16.25','0.16.29'].includes(previous)
    const sameMigration=['0.16.25','0.16.29'].includes(previous)
    const sameFactory=previous==='0.16.29'
    assert.deepEqual(r.impactChanges,sameImpact?[]:impact.map((path,i)=>({path,from:before[i],to:payload[path]})))
    assert.deepEqual(r.migrationChange,sameMigration?null:{path:migration,from:priorMigration[previous]??priorCommon,to:payload[migration]})
    assert.deepEqual(r.factoryChange,sameFactory?null:{path:factory,from:priorFactory[previous]??commonFactory,to:payload[factory]})
    assert.deepEqual(r.factoryBundleChange,sameFactory?null:{from:priorBundles[previous]??commonBundle,to:factoryBundle})
    const skillChanges=[r.migrationChange,r.factoryChange,...r.impactChanges].filter(Boolean)
    for(const {path,from,to} of skillChanges){
      assert.notEqual(from,to)
      assert.equal(to,digest(fs.readFileSync(join(base,path))))
    }
    assert.equal(r.matchedFreshInstalls,7)
    assert.equal(r.reviewedSkills,15)
    assert.equal(r.verifiedPayloadChanges,changed)
    assert.equal(r.verifiedStateChanges,14)
    assert.deepEqual(r.verifiedPlans.map(p=>p.products),combinations)
    assert.equal(r.verifiedPlans.flatMap(p=>p.changes).length,changed+14)
    assert.equal(digest(JSON.stringify(r.verifiedPlans)),planDigests[previous])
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
      const {changes}=r.verifiedPlans[i]
      const files=changes.filter(c=>!c.path.startsWith('.ai-se/state/'))
      assert.deepEqual(changes.filter(c=>c.path.startsWith('.ai-se/state/')).map(c=>c.path),
        ['.ai-se/state/previous.json','.ai-se/state/release.json'])
      assert.deepEqual(files.filter(c=>c.from===null).map(c=>c.path),r.refusedLocalCollisions[i].paths)
      for(const change of files)if(change.from!==null)assert.ok(paths.includes(change.path))
      assert.deepEqual(files.find(c=>c.path===policy)??null,r.policyChange)
      const expectedSkills=[]
      const required=[policy,'.ai-se/runtime/hook.mjs']
      if(products.includes('codex'))required.push('.codex/hooks.json','.codex/agents/ai-se-analyst.toml')
      if(products.includes('claude'))required.push('.claude/settings.json','.claude/agents/ai-se-analyst.md')
      if(products.includes('copilot'))required.push('.github/hooks/ai-se.json','.github/agents/ai-se-analyst.agent.md')
      for(const product of products){
        if(product==='copilot'&&products.length>1)continue
        const prefix={codex:'.agents/',claude:'.claude/',copilot:'.github/'}[product]
        if(sameImpact)for(const path of impact)assert.ok(paths.includes(prefix+path))
        if(sameMigration)assert.ok(paths.includes(prefix+migration))
        if(sameFactory)assert.ok(paths.includes(prefix+factory))
        for(const {path,from,to} of skillChanges){
          expectedSkills.push({path:prefix+path,from,to})
          const probes=from===null?r.refusedLocalCollisions[i].paths:paths
          assert.ok(probes.includes(prefix+path),previous+' '+prefix+path)
          assert.deepEqual(files.find(c=>c.path===prefix+path),{path:prefix+path,from,to})
        }
      }
      if(sameImpact)assert.deepEqual(files,expectedSkills)
      for(const path of required)assert.ok(paths.includes(path),previous+' '+path)
    }
    assert.deepEqual(r.lockedFleetChecks,['before-update','after-update'])
    assert.deepEqual(r.updateMethods,['fleet','single'])
    assert.deepEqual(r.interruptedFleet,{failure:'last-ledger-rename',restoredProjects:7,retry:true})
    assert.deepEqual([r.refusedEditChanges,r.refusedCollisionChanges,r.lockedFleetChanges],[0,0,0])
    assert.deepEqual([r.updateAndRollback,r.originalFilesRestored,r.productExecution],[true,true,false])
  }
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {generateKeyPairSync,sign} from 'node:crypto'
import {base,deploy,doctor,products,release} from '../src/distribution.mjs'
import {resolvePolicy,assess,digest,read} from '../src/policy.mjs'
import {respond} from '../src/hook.mjs'
import {score,createCandidate} from '../src/factory.mjs'
function temp(t) {
  const dir=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'会員 管理-')))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return dir
}
const cli=(...args)=>spawnSync(process.execPath,[join(base,'ai-se.mjs'),...args],{encoding:'utf8'})
test('A01 案件が組織の規約を広げられない。別案件へ引き継がない',()=>{
  const p=resolvePolicy({organization:{commands:['pwd'],denyTools:['Write'],parallel:'off'},
    customer:{commands:['pwd','ls'],denyTools:[]},project:{parallel:'active'}})
  assert.deepEqual(p.commands,['pwd'])
  assert.deepEqual(p.denyTools,['write'])
  assert.deepEqual(p.conflicts,['customer.commands','project.parallel'])
  assert.equal(p.parallel,'off')
  assert.deepEqual(resolvePolicy().denyTools,[])
  assert.throws(()=>resolvePolicy({sprint:{command:['pwd']}}))
})
test('A05 直接・推移依存、別送信先、署名・期限・対象の変更',()=>{
  const policy=resolvePolicy({organization:{destinations:['https://sample.invalid'],packages:['widget@1','dep@1']}})
  const request={project:'LAB',operation:'install',scope:'test',revision:'001',target:'widget@1',dependencies:['widget@1','dep@1']}
  const bytes=Buffer.from(JSON.stringify(request))
  assert.equal(assess(policy,bytes).decision,'hold')
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const a={approver:'test-only',at:'2026-01-01T00:00:00Z',expires:'2026-01-03T00:00:00Z'}
  const now=Date.parse('2026-01-02T00:00:00Z')
  a.signature=sign(null,Buffer.from(JSON.stringify(['ai-se/v2',digest(bytes),digest(JSON.stringify(policy)),a.approver,a.at,a.expires])),privateKey).toString('base64')
  assert.equal(assess(policy,bytes,a,publicKey,now).decision,'verified')
  assert.equal(assess(policy,bytes,a,publicKey,Date.parse(a.expires)).decision,'deny')
  const check=patch=>assess(policy,JSON.stringify({...request,...patch}),a,publicKey,now)
  assert.equal(check({revision:'002'}).decision,'deny')
  assert.equal(check({dependencies:['widget@1','dep@2']}).decision,'deny')
  const send={project:'LAB',operation:'send',scope:'test',revision:'123',target:'https://sample.invalid/files',classification:'synthetic'}
  for (const patch of [{classification:'customer'},{target:'http://sample.invalid'},{target:'https://sample.invalid.example.org'}]) {
    assert.equal(assess(policy,JSON.stringify({...send,...patch})).decision,'deny')
  }
  assert.equal(assess(policy,JSON.stringify(send)).decision,'hold')
})
test('A05 変更先制限・入力不正・機密の非表示',t=>{
  const root=temp(t)
  const run=(tool_name,tool_input)=>respond('codex',root,{tool_name,tool_input})
  assert.deepEqual(run('Write',{file_path:'src/app.js'}),{})
  for(const tool of ['Glob','Grep','list_dir'])assert.deepEqual(run(tool,{}),{})
  assert.equal(run('Grep',{path:'.env'}).hookSpecificOutput.permissionDecision,'deny')
  assert.deepEqual(run('apply_patch',{patch:'*** Begin Patch\n*** Add File: src/new.js\n+ok\n*** End Patch'}),{})
  for(const result of [
    run('apply_patch',{patch:'*** Update File: a\n*** Move to: .ai-se/policies/project.json'}),
    run('Edit',{file_path:'../external'}),
    run('Write',{file_path:'.env.test'}),
    run('Bash',{command:'npm install SECRET'}),
    run('unknown',{}),respond('codex',root,null)
  ]) {
    assert.equal(result.hookSpecificOutput.permissionDecision,'deny')
    assert.ok(!JSON.stringify(result).includes('SECRET'))
  }
})
for(const product of products)test('A04/A08 '+product+' の配布とHook実行、再導入、変更保護、解除',t=>{
  const dir=temp(t)
  const vs=product==='copilot'
  const settings=product==='claude'?'.claude/settings.json':vs?'.github/hooks/ai-se.json':'.codex/hooks.json'
  const original='{"hooks":{"SessionStart":[]}}\n'
  const file=join(dir,settings)
  fs.mkdirSync(join(dir,settings.split('/').slice(0,-1).join('/')),{recursive:true})
  fs.writeFileSync(file,original)
  const install=()=>deploy('install',dir,[product],true)
  assert.ok(deploy('install',dir,[product]).changes.length>5)
  assert.equal(fs.readFileSync(file,'utf8'),original)
  install()
  assert.deepEqual(install().changes,[])
  assert.deepEqual(read(file).hooks.SessionStart,[])
  assert.equal(doctor(dir).filesMatch,true)
  const event=read(file).hooks[vs?'preToolUse':'PreToolUse'][0]
  assert.match(vs?event.command:event.hooks[0].command,/\.ai-se\/runtime\/hook.mjs/)
  function run(command) {
    const input=JSON.stringify(vs?{toolName:'bash',toolArgs:JSON.stringify({command})}:{tool_name:'Bash',tool_input:{command}})
    const p=spawnSync(process.execPath,['.ai-se/runtime/hook.mjs',product],{cwd:dir,input,encoding:'utf8'})
    assert.equal(p.status,0,p.stderr)
    return JSON.parse(p.stdout)
  }
  assert.deepEqual(run('git status'),{})
  const result=run('npm install SECRET')
  assert.equal((vs?result:result.hookSpecificOutput).permissionDecision,'deny')
  fs.appendFileSync(file,' ')
  assert.equal(doctor(dir).filesMatch,false)
  assert.throws(()=>deploy('uninstall',dir,null,true),/ローカル/)
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').slice(0,-1))
  deploy('uninstall',dir,null,true)
  assert.equal(fs.readFileSync(file,'utf8'),original)
  assert.equal(doctor(dir).installed,false)
})
test('A08 旧版の再現、更新後に一世代戻す',t=>{
  const dir=temp(t)
  deploy('install',dir,undefined,true)
  const key='.ai-se/runtime/policy.mjs',path=join(dir,key),manifest=join(dir,'.ai-se/state/release.json')
  const old=read(manifest)
  const source=fs.readFileSync(path,'utf8')
  delete old.recoveryHash
  old.version='0.1.0'
  old.files[key]=digest('// old')
  fs.writeFileSync(path,'// old')
  fs.writeFileSync(manifest,JSON.stringify(old))
  deploy('update',dir,undefined,true)
  assert.equal(fs.readFileSync(path,'utf8'),source)
  deploy('rollback',dir,undefined,true)
  assert.equal(fs.readFileSync(path,'utf8'),'// old')
  assert.equal(doctor(dir).version,'0.1.0')
})
test('A08 配布先の一括検査、重複拒否、変更の明示',t=>{
  const a=temp(t),b=temp(t)
  const file=join(a,'fleet.json')
  const save=dir=>fs.writeFileSync(file,JSON.stringify({version:release,operation:'install',targets:[{dir:a},{dir}]}))
  save(a)
  assert.equal(cli('fleet',file,'--apply').status,1)
  assert.equal(doctor(a).installed,false)
  save(b)
  assert.equal(cli('fleet',file).status,0)
  assert.equal(doctor(b).installed,false)
  const p=cli('fleet',file,'--apply')
  assert.equal(p.status,0,p.stderr)
  for(const x of [a,b]) assert.ok(doctor(x).filesMatch)
})
test('A08 配置先のリンクを拒否する',t=>{
  const a=temp(t),b=temp(t)
  fs.symlinkSync(b,join(a,'.agents'),'junction')
  assert.throws(()=>deploy('install',a,['codex'],true),/リンク/)
  assert.deepEqual(fs.readdirSync(b),[])
})
test('A09 候補生成と独立した観測記録の集計。欠測・重複を拒否',t=>{
  const root=temp(t)
  const spec=read(join(base,'examples/candidate.json'))
  const output=createCandidate(spec,root)
  assert.equal(output.sha256,digest(fs.readFileSync(join(output.folder,'SKILL.md'))))
  assert.throws(()=>createCandidate({...spec,name:'ai-se-impact'},root))
  const key=read(join(root,spec.name+'.development.json'))
  const caseHash=digest(JSON.stringify(key.cases))
  const rows=spec.examples.flatMap(c=>[1,2,3].map(trial=>({skill:key.skill,caseHash,id:c.id,trial,variant:'candidate',triggered:c.expected,
    passed:true,violation:false,evidence:c.id+trial,environment:'fixture',model:'fake',permissions:'test',start:'test',version:output.bundles.candidate,observedBundle:output.inspection.bundleHash})))
  assert.equal(score(key,rows).report[0].meetsTargets,true)
  assert.equal(score(key,rows).report[0].meanTokens,null)
  assert.throws(()=>score({...key,skill:'ai-se-unrelated'},rows),/評価対象/)
  assert.throws(()=>score({...key,cases:[...key.cases].reverse()},rows),/正解表/)
  rows[0].violation=true
  assert.equal(score(key,rows).report[0].meetsTargets,false)
  assert.throws(()=>score(key,rows.slice(1)))
  assert.throws(()=>score(key,[...rows,rows[0]]))
})

test('A08 旧版だけにあるパスを再利用した利用者のファイルを復帰時に守る',t=>{
  const dir=temp(t)
  deploy('install',dir,['codex'],true)
  const key='.agents/skills/ai-se-impact/old.md'
  const manifest=join(dir,'.ai-se/state/release.json')
  const removed=join(dir,key)
  const old=read(manifest)
  fs.writeFileSync(removed,'old')
  delete old.recoveryHash
  old.version='0.2.0'
  old.files[key]=digest('old')
  fs.writeFileSync(manifest,JSON.stringify(old))
  deploy('update',dir,undefined,true)
  assert.ok(!fs.existsSync(removed))
  fs.writeFileSync(removed,'personal')
  assert.throws(()=>deploy('rollback',dir,undefined,true),/復元先/)
  assert.equal(fs.readFileSync(removed,'utf8'),'personal')
  fs.writeFileSync(join(dir,'.ai-se/state/.gitignore'),'mine')
  for(const op of ['uninstall','update'])assert.throws(()=>deploy(op,dir,undefined,true),/ローカル/)
})

test('A04 変更後にJSONと競合を検査し、入力内容は転記しない',t=>{
  const root=temp(t)
  fs.writeFileSync(join(root,'test.json'),'SECRET')
  const vs=respond('copilot',root,{toolName:'edit',toolArgs:{path:'test.json'}},'post')
  assert.match(vs.additionalContext,/JSON/)
  assert.ok(!vs.additionalContext.includes('SECRET'))
  fs.writeFileSync(join(root,'test.json'),'{}')
  assert.deepEqual(respond('claude',root,{tool_name:'Write',tool_input:{file_path:'test.json'}},'post'),{})
  fs.writeFileSync(join(root,'test.js'),'<<<<<<< HEAD\nold')
  const codex=respond('codex',root,{tool_name:'apply_patch',tool_input:{patch:'*** Update File: test.js'}},'post')
  assert.match(codex.hookSpecificOutput.additionalContext,/競合/)
})

test('A04 配布した手順は読み取り可能。編集や複数コマンドは拒否',t=>{
  const root=temp(t)
  const path='.agents/skills/ai-se-impact/SKILL.md'
  const run=(tool_name,tool_input)=>respond('codex',root,{tool_name,tool_input})
  assert.deepEqual(run('read',{path}),{})
  assert.deepEqual(run('exec_command',{cmd:'cat '+path,workdir:root}),{})
  assert.deepEqual(run('exec_command',{cmd:'cat "'+join(root,path)+'"'}),{})
  assert.equal(run('write',{path}).hookSpecificOutput.permissionDecision,'deny')
  assert.equal(run('exec_command',{cmd:'cat '+path+'; pwd'}).hookSpecificOutput.permissionDecision,'deny')
})

test('A07 証跡の追跡は欠番、未完、変更後の差異を検出する',t=>{
  const dir=temp(t)
  const file=join(dir,'model.json')
  fs.writeFileSync(file,'test')
  const ref={file:'model.json',sha256:digest('test')}
  const ledger={requirements:['R01','R02'],entries:[{requirement:'R01',story:'US-1',test:'TC-1',
    design:'D-1',criterion:'AC-1',outcome:'pending',scope:'model',changes:[ref],evidence:ref}]}
  const path=join(dir,'trace.json')
  fs.writeFileSync(path,JSON.stringify(ledger))
  const p=cli('trace',dir,path)
  assert.equal(p.status,2)
  assert.deepEqual(JSON.parse(p.stdout).missing,['R02'])
  assert.deepEqual(JSON.parse(p.stdout).open,['TC-1'])
  fs.writeFileSync(file,'changed')
  assert.equal(cli('trace',dir,path).status,1)
})

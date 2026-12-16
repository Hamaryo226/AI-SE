import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {base,deploy,doctor,standalone} from '../src/distribution.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {unpack,digest} from '../office/package.mjs'

function temp(t){
  const tmp=fs.mkdtempDisposableSync(join(tmpdir(),'単体 配置-'))
  t.after(()=>tmp.remove())
  return fs.realpathSync(tmp.path)
}
function write(path,bytes){
  fs.mkdirSync(dirname(path),{recursive:true})
  fs.writeFileSync(path,bytes)
}
function run(cwd,...args){
  return spawnSync(process.execPath,args,{cwd,encoding:'utf8',timeout:10000})
}
function ok(result){
  assert.equal(result.status,0,result.stderr)
  return JSON.parse(result.stdout)
}
async function kit(t){
  const root=temp(t), zip=join(root,'standalone.zip')
  const before=await standalone([zip])
  assert.deepEqual(fs.readdirSync(root),[])
  const result=ok(run(root,join(base,'ai-se.mjs'),'standalone',zip,'--apply'))
  const bytes=fs.readFileSync(zip)
  assert.equal(before.sha256,digest(bytes))
  assert.equal(result.sha256,before.sha256)
  await assert.rejects(standalone([zip,'--apply']),/既に/)
  for(const [key,data] of unpack(bytes))write(join(root,key),data)
  fs.unlinkSync(zip)
  return root
}
test('単体版 ZIPだけから3製品のスキル・役割を配置し、資料と権限と指示を検査',async t=>{
  const root=await kit(t)
  const roles=fs.readdirSync(join(root,'agents/codex')).map(f=>f.slice(0,-5))
  const skills=fs.readdirSync(join(root,'skills'))
  assert.equal(roles.length,24)
  assert.equal(skills.length,15)
  for(const [product,s,a,ext] of [['codex','.agents','.codex','.toml'],['claude','.claude','.claude','.md'],['copilot','.github','.github','.agent.md']]){
    const dir=temp(t), args=[dir,'--product='+product]
    const plan=ok(run(root,'install.mjs',...args))
    assert.deepEqual(fs.readdirSync(dir),[])
    const placed=ok(run(root,'install.mjs',...args,'--apply'))
    assert.deepEqual(placed.changes,plan.changes)
    assert.deepEqual((await standalone(args)).changes,[])
    assert.equal(placed.changes.length,45)
    assert.ok(placed.changes.every(k=>k.startsWith(s+'/skills/')||k.startsWith(a+'/agents/')))
    for(const name of skills){
      const report=inspectSkill(join(dir,s,'skills',name))
      assert.deepEqual(report.findings,[],name)
    }
    for(const name of roles){
      const file=fs.readFileSync(join(dir,a,'agents',name+ext),'utf8')
      const original=fs.readFileSync(join(base,'roles',name+'.md'),'utf8').trim()
      if(product==='codex'){
        assert.equal(JSON.parse(file.split('\n')[0].slice(7)),name.replaceAll('-','_'))
        assert.ok(JSON.parse(file.split('\n')[2].slice('developer_instructions = '.length)).startsWith(original))
      }else{
        assert.ok(file.startsWith('---\nname: '+name+'\ndescription: '))
        assert.ok(file.includes(original))
      }
    }
    for(const key of placed.changes){
      const text=fs.readFileSync(join(dir,key),'utf8')
      assert.doesNotMatch(text,/\.ai-se\/|ai-se\.mjs|quality (preflight|scope|run|gate)|AI-SE本体|references\/commands.md/)
      if(key.endsWith('/SKILL.md')||key.startsWith(a+'/agents/'))assert.match(text,/単体での進め方/)
    }
    assert.deepEqual(ok(run(root,'install.mjs',...args,'--apply')).changes,[])
  }
})
test('単体版 選んだ1人・1スキルだけで動作し、移行ツールを別の案件から実行できる',async t=>{
  const root=await kit(t), one=temp(t), other=temp(t)
  const cmd=(...args)=>run(root,'install.mjs',...args,'--product=codex','--apply')
  fs.unlinkSync(join(root,'skills/ai-se-impact/SKILL.md'))
  assert.deepEqual(ok(cmd(one,'--agents=ai-se-qa')).changes,['.codex/agents/ai-se-qa.toml'])
  assert.deepEqual(fs.readdirSync(one),['.codex'])
  assert.equal(ok(cmd(other,'--skills=ai-se-migration')).changes.length,3)
  assert.deepEqual(fs.readdirSync(other),['.agents'])
  const script='.agents/skills/ai-se-migration/scripts/compare.mjs'
  const compare=()=>run(other,script,'old.json','new.json','id')
  write(join(other,'old.json'),'[{"id":"01","n":1}]')
  write(join(other,'new.json'),'[{"n":1,"id":"01"}]')
  assert.deepEqual(ok(compare()).changes,[])
  write(join(other,'new.json'),'[{"id":"01","n":"1"}]')
  assert.equal(compare().status,1)
  write(join(other,'new.json'),'[]')
  assert.equal(compare().status,1)
  write(join(other,'old.json'),'[]')
  assert.equal(compare().status,2)
  const empty=temp(t)
  write(join(root,'skills/ai-se-migration/scripts/compare.mjs'),'broken')
  for(const id of ['ai-se-migration','ai-se-impact']){
    assert.match(cmd(empty,'--skills='+id).stderr,/不足または変更/)
    assert.deepEqual(fs.readdirSync(empty),[])
  }
})
test('単体版 既存設定を保持し、誤指定・競合・リンク・管理案件では書き込まない',async t=>{
  const root=temp(t)
  const add=(...args)=>standalone([root,'--product=claude',...args,'--apply'])
  for(const flag of ['--skills=','--agents=ai-se-missing','--skills=ai-se-impact,ai-se-impact','--product=claude','--skills=../escape','--apply','--preview'])
    await assert.rejects(add(flag))
  assert.deepEqual(fs.readdirSync(root),[])
  const settings=join(root,'.claude/settings.json')
  write(settings,'{"existing":true}')
  const role=join(root,'.claude/agents/ai-se-qa.md')
  write(role,'existing')
  const pair=()=>add('--skills=ai-se-design,ai-se-implement','--agents=ai-se-qa')
  await assert.rejects(pair(),/既存/)
  assert.equal(fs.readFileSync(role,'utf8'),'existing')
  const folder=join(root,'.claude/skills'), outside=temp(t)
  assert.equal(fs.existsSync(folder),false)
  fs.symlinkSync(outside,folder,'junction')
  await assert.rejects(add('--skills=ai-se-design'),/リンク/)
  fs.unlinkSync(folder)
  assert.deepEqual(fs.readdirSync(outside),[])
  fs.unlinkSync(role)
  assert.equal((await pair()).changes.length,3)
  assert.equal(fs.readFileSync(settings,'utf8'),'{"existing":true}')
  write(join(folder,'ai-se-design/scripts/local.mjs'),'local')
  await assert.rejects(pair(),/別のファイル/)
  const managed=temp(t)
  deploy('install',managed,['codex'],true)
  await assert.rejects(standalone([managed,'--product=claude','--apply']),/管理領域/)
  assert.equal(doctor(managed).filesMatch,true)
  assert.match(fs.readFileSync(join(managed,'.codex/agents/ai-se-qa.toml'),'utf8'),/quality preflight/)
})
test('単体版 書き込み中断時は新しく作った項目だけを取り消す',async t=>{
  const root=temp(t), original=fs.writeFileSync
  const config=join(root,'.claude/settings.json')
  write(config,'{}')
  let writes=0
  t.mock.method(fs,'writeFileSync',(fd,bytes,...args)=>{
    if(typeof fd==='number'&&++writes===2){
      original(fd,bytes.subarray(0,5))
      throw Error('試験用の書き込み中断')
    }
    return original(fd,bytes,...args)
  })
  await assert.rejects(standalone([root,'--product=claude','--skills=ai-se-impact','--apply']),/書き込み中断/)
  assert.equal(writes,2)
  assert.deepEqual(fs.readdirSync(join(root,'.claude')),['settings.json'])
  assert.equal(fs.readFileSync(config,'utf8'),'{}')
})

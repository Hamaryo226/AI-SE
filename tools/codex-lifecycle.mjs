// Local Codex discovery across releases. No live provider, user profile or Hook trust grant.
import fs from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {legacy,archives} from './archives.mjs'
import {base,release,deploy,doctor,products,direct,fleet} from '../src/distribution.mjs'
import {digest} from '../src/policy.mjs'
import {inspectCodex} from '../src/codex.mjs'

const roles=fs.readdirSync(join(base,'roles')).sort().map(file=>{
  const guide=fs.readFileSync(join(base,'roles',file),'utf8')
  return [file.slice(0,-3).replaceAll('-','_'),guide.split(/\r?\n/).find(line=>line.trim()&&!line.startsWith('#'))]
})
assert.equal(roles.length,24)
export function observeRoles(body){
  const search=body.input.find(item=>item.type==='tool_search_output')
  const items=[...body.tools,...(search?.tools??[])]
  const spawn=items.flatMap(t=>t.tools??[t]).filter(t=>t.name==='spawn_agent')
  const strings=x=>x&&typeof x==='object'?Object.values(x).flatMap(strings):typeof x==='string'?[x]:[]
  const source=strings(spawn).join('\n')
  const ids=source.match(/\bai_se_[a-z0-9_]+\b/g)??[]
  return {search:search?.status??null,spawnTools:spawn.length,
    roleNames:roles.filter(([id])=>ids.includes(id)).map(([id])=>id),
    duplicateNames:ids.length-new Set(ids).size,
    paired:roles.filter(([id,desc])=>source.slice(source.indexOf(id)+id.length).split(/\bai_se_[a-z0-9_]+\b/)[0].includes(desc)&&ids.includes(id)).length,
    descriptions:roles.filter(([,desc])=>source.includes(desc)).length,
    unknown:[...new Set(ids.filter(id=>!roles.some(([name])=>name===id)))].length}
}

export async function lifecycle(temp,root,env,folder,request){
  const prior='0.14.0'
  const old=await legacy(prior,folder,temp)
  const config=join(root,'.codex/hooks.json')
  const original='{ "hooks": {} }\r\n'
  fs.mkdirSync(join(root,'.codex'))
  fs.writeFileSync(config,original,{flag:'wx',mode:0o600})
  const mode=()=>fs.statSync(config).mode&0o777
  const before=mode()
  const second=join(temp.path,'一括 もう1件')
  fs.mkdirSync(second)
  const results=[]
  for(let n=1;n<=3;n++){
    const inspect=async(step,version,variants=['codex'])=>{
      const state=doctor(root)
      const managed=!!version&&step!=='direct'
      assert.equal(state.installed,managed)
      assert.equal(state.version,managed?version:undefined)
      assert.equal(state.filesMatch,managed)
      const info=await inspectCodex(root,env)
      assert.equal(info.skillErrors+info.hookErrors,0)
      assert.equal(info.discoveryOk,!!version)
      assert.equal(info.configured,false)
      assert.equal(info.skills.length,version?15:0)
      assert.equal(info.hooks.length,version?2:0)
      assert.ok(info.hooks.every(h=>h.trustStatus==='untrusted'))
      const exposure=await request()
      const originalRestored=fs.readFileSync(config,'utf8')===original&&mode()===before
      assert.equal(originalRestored,!version)
      results.push({n,step,version:version??null,products:state.products??[],skills:info.skills,hooks:info.hooks,
        filesMatch:state.filesMatch,originalRestored,exposure})
      if(managed)assert.deepEqual(state.products,variants)
    }
    await inspect('before')
    old.deploy('install',root,['codex'],true)
    await inspect('old',prior)
    deploy('update',root,['codex'],true)
    await inspect('updated',release)
    assert.deepEqual(deploy('install',root,['codex'],true).changes,[])
    await inspect('again',release)
    const file=join(root,'.agents/skills/ai-se-impact/SKILL.md')
    const content=fs.readFileSync(file)
    fs.appendFileSync(file,'\n架空のローカル追記\n')
    const changed=digest(fs.readFileSync(file))
    assert.equal(doctor(root).changed.length,1)
    for(const operation of ['update','rollback','uninstall']){
      assert.throws(()=>deploy(operation,root,['codex'],true),/ローカル変更/)
      assert.equal(digest(fs.readFileSync(file)),changed)
    }
    fs.writeFileSync(file,content)
    deploy('rollback',root,['codex'],true)
    await inspect('rollback',prior)
    deploy('rollback',root,['codex'],true)
    await inspect('return',release)
    deploy('uninstall',root,['codex'],true)
    await inspect('removed')
    deploy('install',root,products,true)
    await inspect('combined',release,products)
    deploy('uninstall',root,products,true)
    await inspect('clean')
    const group={version:release,operation:'install',targets:[root,second].map(dir=>({dir,products:['codex']}))}
    fleet(group,true)
    assert.ok(fleet(group,true).every(r=>!r.changes.length))
    await inspect('fleet',release)
    fleet({...group,operation:'uninstall'},true)
    await inspect('fleet-removed')
    // Only this synthetic fixture. Direct placement requires a clean hook location.
    const hold=join(temp.path,'fixture.json')
    fs.renameSync(config,hold)
    const expected=direct(root,['codex'])
    direct(root,['codex'],{expected,apply:true})
    assert.ok(direct(root,['codex']).files.every(f=>!f.added))
    await inspect('direct',release)
    direct(root,['codex'],{expected,apply:true,remove:true})
    assert.ok(!fs.existsSync(config))
    fs.renameSync(hold,config)
    await inspect('direct-removed')
  }
  return {previous:archives[prior],config:digest(original),driftRefusals:9,results}
}

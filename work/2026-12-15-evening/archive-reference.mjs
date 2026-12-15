// Read ZIP content only. No imports from any installer, auditor, or project ZIP parser.
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const hash=v=>v==null?null:createHash('sha256').update(v).digest('hex')
const dir=import.meta.dirname
const versions=['0.15.0',...[5,9,11,14,15,17,19,25,29,35,41].map(n=>'0.16.'+n)]
const latest='0.16.42'
const config=[
 ['codex','.agents','.codex/agents/','.toml','.codex/hooks.json','{ "custom": 12345678901234567899 }\r\n'],
 ['claude','.claude','.claude/agents/','.md','.claude/settings.json','{"theme":"dark"}'],
 ['copilot','.github','.github/agents/','.agent.md','.github/hooks/ai-se.json','{"version":1,"hooks":{"preToolUse":[]}}\r\n']
]
const combos=Array.from({length:7},(_,i)=>config.filter((_,b)=>(i+1)&(1<<b)).map(r=>r[0]))
const json=x=>JSON.stringify(x,null,2)+'\n'
function archive(version){
  const dirName=version===latest?dir:resolve(dir,'../..',version==='0.16.41'?'g4':'.')
  const path=join(dirName,'AI-SE-'+version+'-preview.zip')
  const sha=hash(readFileSync(path))
  const get=(...flags)=>execFileSync('unzip',flags,{encoding:'utf8'})
  const read=name=>get('-p',path,name)
  const all=get('-Z1',path).trimEnd().split('\n')
  assert.equal(new Set(all).size,all.length)
  const entries=all.filter(n=>/^(roles|skills)\//.test(n)).sort()
  assert.deepEqual(JSON.parse(read('tools/sources.json')).filter(n=>/^(roles|skills)\//.test(n)),entries)
  assert.equal(entries.filter(n=>n.endsWith('/SKILL.md')).length,15)
  const content=Object.fromEntries([...entries,'src/hook.mjs','src/policy.mjs'].map(n=>[n,read(n)]))
  return {version,sha,read,content}
}
function settings(product){
  const vs=product==='copilot'
  const command=product==='claude'?'node "${CLAUDE_PROJECT_DIR}/.ai-se/runtime/hook.mjs" claude':'node .ai-se/runtime/hook.mjs '+product
  const event=phase=>vs?[{type:'command',command:command+' '+phase,timeoutSec:10}]:[{hooks:[{type:'command',command:command+' '+phase,timeout:10}]}]
  if(vs)return json({version:1,hooks:{preToolUse:event('pre'),postToolUse:event('post')}})
  const hooks={PreToolUse:event('pre'),PostToolUse:event('post')}
  return product==='claude'?json({theme:'dark',hooks}):json({custom:JSON.rawJSON('12345678901234567899'),hooks})
}
function project({version,content},products){
  const payload={'.ai-se/runtime/hook.mjs':content['src/hook.mjs'],'.ai-se/runtime/policy.mjs':content['src/policy.mjs']}
  const original={}
  for(const [p,folder,roles,ext,hook,initial] of config){
    if(!products.includes(p))continue
    original[hook]=initial
    // Ledger serialization orders skills before roles, unlike ZIP filename order.
    for(const n of Object.keys(content)){
      if(n.startsWith('skills/')&&(p!=='copilot'||products.length===1))payload[folder+'/'+n]=content[n]
    }
    for(const [n,text] of Object.entries(content)){
      if(!n.startsWith('roles/'))continue
      const id=n.slice(6,-3)
      const description=text.match(/^# [^\n]+\n\n([^\n]+)/)?.[1]
      assert.ok(description,n)
      const q=JSON.stringify
      payload[roles+id+ext]=(p==='codex'?
        ['name = '+q(id.replaceAll('-','_')),'description = '+q(description),'developer_instructions = '+q(text),'']:
        ['---','name: '+id,'description: '+q(description),'---','',text]).join('\n')
    }
    payload[hook]=settings(p)
  }
  const files=Object.fromEntries(Object.entries(payload).map(([n,b])=>[n,hash(b)]))
  const record={version,products,files,original}
  const ledger=backup=>json({...record,recoveryHash:hash(JSON.stringify([version,products,files,original,hash(backup)]))})
  return {files,ledger,backup:()=>json({record,files:payload})}
}
const current=archive(latest)
assert.equal(current.sha,'b8cc49ea05d22d0d56f158fd83125ab122281cf7a5484474a08d8070b11a0e85')
const controls=new Set()
const results=[]
const byPath=(a,b)=>a.path<b.path?-1:a.path>b.path?1:0
for(const version of versions){
  const source=archive(version)
  const report=JSON.parse(current.read('evidence/upgrade'+(version==='0.15.0'?'':'-16'+version.split('.')[2])+'.json'))
  assert.deepEqual([report.previous,report.release,report.archive],[version,latest,source.sha])
  assert.deepEqual(report.verifiedPlans.map(p=>p.products),combos)
  const sets=[]
  const edits=[],collisions=[]
  for(const {products,changes} of report.verifiedPlans){
    const a=project(source,products),b=project(current,products)
    const paths=[...new Set([...Object.keys(a.files),...Object.keys(b.files)])]
    const delta=paths.filter(n=>a.files[n]!==b.files[n]).map(path=>({path,from:a.files[path]??null,to:b.files[path]??null}))
    const snapshot=a.backup()
    const expected=[...delta,
      {path:'.ai-se/state/previous.json',from:null,to:hash(snapshot)},
      {path:'.ai-se/state/release.json',from:hash(a.ledger(null)),to:hash(b.ledger(snapshot))}
    ].sort(byPath)
    const compare=actual=>assert.deepEqual(actual.toSorted(byPath),expected)
    try{compare(changes)}catch(e){
      const mismatches=expected.filter(item=>!changes.some(c=>c.path===item.path&&c.from===item.from&&c.to===item.to))
      throw Error(version+' '+products+' '+changes.length+'/'+expected.length+' '+JSON.stringify(mismatches.slice(0,2)))
    }
    const probe=(kind,mutate)=>{
      if(controls.has(kind))return
      const copy=structuredClone(changes)
      mutate(copy)
      assert.throws(()=>compare(copy),{code:'ERR_ASSERTION'})
      controls.add(kind)
    }
    if(delta.length){
      probe('missing',c=>c.splice(c.findIndex(a=>a.path===delta[0].path),1))
      probe('duplicate',c=>c.push({...c[0]}))
      probe('wrongProduct',c=>c[0].path='.github/'+c[0].path)
      probe('wrongPayloadHash',c=>c[0].to='b'.repeat(64))
    }
    probe('wrongBackup',c=>c.find(r=>r.path.endsWith('previous.json')).to='0'.repeat(64))
    probe('wrongLedger',c=>c.find(r=>r.path.endsWith('release.json')).from=null)
    const existing=Object.keys(a.files)
    const probes=existing.filter(n=>a.files[n]!==b.files[n]||n.startsWith('.ai-se/runtime/')||
      config.some(row=>row[4]===n)||n.includes('/agents/ai-se-analyst.')||
      /\/skills\/ai-se-(impact\/(SKILL|references\/classification)|migration\/SKILL|skill-factory\/SKILL)\.md$/.test(n)).sort()
    const added=paths.filter(n=>!(n in a.files)).sort()
    edits.push({products,paths:probes})
    collisions.push({products,paths:added})
    sets.push({products,paths:paths.length,changed:delta.length,added:added.length,editProbes:probes.length,
      notProbed:existing.length-probes.length,sha256:hash(json(expected))})
  }
  assert.deepEqual(report.refusedLocalEdits,edits)
  assert.deepEqual(report.refusedLocalCollisions,collisions)
  assert.deepEqual(report.refusedFleetEdits,edits.at(-1).paths)
  assert.deepEqual(report.refusedFleetCollisions,collisions.at(-1).paths)
  assert.deepEqual([report.refusedEditChanges,report.refusedCollisionChanges,report.lockedFleetChanges],[0,0,0])
  assert.deepEqual(report.interruptedFleet,{failure:'last-ledger-rename',restoredProjects:7,retry:true})
  const payload=sets.reduce((n,r)=>n+r.changed,0)
  assert.equal(payload,report.verifiedPayloadChanges)
  assert.equal(report.verifiedStateChanges,14)
  results.push({version,archive:source.sha,payload,state:14,sets})
}
assert.equal(controls.size,6)
console.log(json({candidate:current.sha,results,controls:[...controls],executedInstallers:0}).trimEnd())

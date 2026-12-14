// SEC-053. In-memory app-server replies and disposable deployment fixtures only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,realpathSync,writeFileSync,appendFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {base,deploy} from '../src/distribution.mjs'
import {digest} from '../src/policy.mjs'
import {discovery,doctorCodex,inspectCodex} from '../src/codex.mjs'

function project(t,product='codex'){
  const temp=mkdtempDisposableSync(join(tmpdir(),'設定点検 架空-'))
  t.after(()=>temp.remove())
  const root=realpathSync(temp.path)
  deploy('install',root,[product],true)
  return root
}

function sample(root,expected){
  const skills=Object.entries(expected).map(([name,description])=>({
    name,description,enabled:true,path:join(root,'.agents','skills',name,'SKILL.md')
  }))
  const hooks=['pre','post'].map(phase=>({
    eventName:phase+'ToolUse',command:'node .ai-se/runtime/hook.mjs codex '+phase,
    sourcePath:join(root,'.codex','hooks.json'),enabled:true,trustStatus:phase==='pre'?'managed':'trusted'
  }))
  return [{data:[{cwd:root,skills,errors:[]}]},{data:[{cwd:root,hooks,errors:[]}]}]
}

function mock(root,expected,alter=()=>{}){
  const [skills,hooks]=sample(root,expected)
  const live=new EventEmitter()
  live.stdin=new PassThrough()
  live.stdout=new PassThrough()
  live.kill=()=>live.emit('close')
  const request=[]
  live.stdin.setEncoding('utf8').on('data',line=>{
    const {id,method}=JSON.parse(line)
    request.push(method)
    if(method==='initialize')live.stdout.write('{"id":1,"result":{}}\n')
    if(method==='hooks/list'){
      const replies=[{id:3,result:hooks},{id:2,result:skills}]
      alter(replies)
      live.stdout.end(replies.map(m=>JSON.stringify(m)+'\n').join(''))
    }
  })
  return {launch:()=>live,request}
}

test('SEC-053 両Hookの設定と15本の説明一致は実行前阻止の実証に使わない',async t=>{
  const root=project(t)
  let request
  const result=await doctorCodex(root,async(root,env,expected)=>{
    const app=mock(root,expected)
    request=app.request
    return inspectCodex(root,{},expected,app.launch)
  })
  assert.deepEqual(request,['initialize','initialized','skills/list','hooks/list'])
  assert.equal(result.codex.skills.length,15)
  assert.equal(result.codex.configured,true)
  assert.equal(result.codex.prevention,'unverified')
  assert.equal(result.codex.decision,'hold')
  assert.match(result.warnings.join(' '),/実行前阻止.*実機/)
})

test('SEC-053 未信頼、無効、信頼不明や型違いは設定確認を通らない',()=>{
  const expected={sample:'架空の説明'}
  for(const index of [0,1])for(const patch of [
    {enabled:false},{enabled:'true'},{enabled:1},{enabled:null},
    {trustStatus:'untrusted'},{trustStatus:'unknown'},{trustStatus:undefined}
  ]){
    const [s,h]=sample(base,expected)
    Object.assign(h.data[0].hooks[index],patch)
    const result=discovery(base,s,h,expected)
    assert.equal(result.discoveryOk,true)
    assert.equal(result.configured,false)
  }
})

test('SEC-053 別定義・重複・欠落・旧説明・エラー付きの一覧は検出不成立',()=>{
  const expected={sample:'架空の説明'}
  for(const edit of [
    s=>s.skills[0].description='旧説明',s=>s.skills[0].enabled='false',
    s=>s.skills[0].path='other',s=>s.skills.push(s.skills[0]),s=>s.errors.push({}),
    (s,h)=>h.hooks[0].sourcePath=join(base,'old','.codex','hooks.json'),
    (s,h)=>h.hooks[0].command+=' extra',(s,h)=>h.hooks[0].eventName='postToolUse',
    (s,h)=>h.hooks.pop(),(s,h)=>h.hooks.push(h.hooks[0]),(s,h)=>h.errors.push({})
  ]){
    const [s,h]=sample(base,expected)
    edit(s.data[0],h.data[0])
    const result=discovery(base,s,h,expected)
    assert.equal(result.discoveryOk,false)
    assert.equal(result.configured,false)
  }
})

test('SEC-053 返信欠測、重複、別案件、型不正は照合を保留し応答内容を返さない',async t=>{
  const root=project(t)
  for(const alter of [
    r=>r.pop(),r=>r.splice(1,0,r[0]),r=>r[0].result.data[0].cwd=join(root,'別案件'),
    r=>{const extra=structuredClone(r[0]);extra.result.data[0].hooks[0].enabled=false;r.push(extra)},
    r=>delete r[1].result.data[0].cwd,r=>r[1].result.data.push({}),
    r=>r[0].result.data[0].errors='',r=>r[1].result.data[0].skills={},
    r=>r[0].error={code:'非公開テキスト'}
  ]){
    const result=await doctorCodex(root,(root,env,expected)=>
      inspectCodex(root,{},expected,mock(root,expected,alter).launch))
    assert.equal(result.codex.configured,false)
    assert.equal(result.codex.decision,'hold')
    assert.match(result.codex.reason,/失敗/)
    assert.doesNotMatch(JSON.stringify(result),/非公開テキスト/)
  }
})

test('SEC-053 別製品・配布ロック・変更・旧版では製品への問い合わせ前に停止',async t=>{
  for(const kind of ['other','lock','drift','version','sameVersion']){
    const root=project(t,kind==='other'?'claude':'codex')
    if(kind==='lock')writeFileSync(join(root,'.ai-se','deploy.lock'),'fixture')
    const key='.ai-se/runtime/hook.mjs'
    if(kind==='drift'||kind==='sameVersion')appendFileSync(join(root,key),'\n')
    if(kind==='version'||kind==='sameVersion'){
      const ledger=join(root,'.ai-se/state/release.json')
      const record=JSON.parse(readFileSync(ledger))
      if(kind==='version')record.version='0.15.0'
      else record.files[key]=digest(readFileSync(join(root,key)))
      record.recoveryHash=digest(JSON.stringify([record.version,record.products,record.files,record.original,null]))
      writeFileSync(ledger,JSON.stringify(record))
    }
    let calls=0
    const result=await doctorCodex(root,()=>{calls++})
    assert.equal(calls,0)
    assert.equal(result.codex.configured,false)
    assert.equal(result.codex.decision,'hold')
    if(kind==='sameVersion')assert.match(result.codex.reason,/配布内容/)
    if(kind==='version')assert.match(result.codex.reason,/配布版/)
  }
})

test('SEC-053 一覧照合中の配布ロックで結果を破棄、通常doctorと追加検査の終了値を区別',async t=>{
  const root=project(t)
  // PATH is a disposable fixture. Both --codex calls below are locked or drifted.
  const run=(...args)=>spawnSync(process.execPath,[join(base,'ai-se.mjs'),'doctor',root,...args],
    {cwd:root,env:{PATH:root},encoding:'utf8'})
  assert.equal(run().status,0)
  const result=await doctorCodex(root,(root,env,expected)=>{
    writeFileSync(join(root,'.ai-se/deploy.lock'),'fixture')
    return discovery(root,...sample(root,expected),expected)
  })
  assert.equal(result.codex.configured,false)
  assert.equal(result.deploymentLocked,true)
  const locked=run('--codex')
  assert.equal(locked.status,2)
  assert.equal(JSON.parse(locked.stdout).codex.decision,'hold')
  assert.equal(run().status,2)
  appendFileSync(join(root,'.ai-se/runtime/hook.mjs'),'\n')
  assert.equal(run('--codex').status,1)
})

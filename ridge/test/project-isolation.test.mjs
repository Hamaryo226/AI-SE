import test from 'node:test'
import assert from 'node:assert/strict'
import {copyFileSync,linkSync,mkdtempDisposableSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {compact,revisionId} from '../src/continuity.mjs'
import {base,release} from '../src/distribution.mjs'
import {digest,levels,loadPolicy,read} from '../src/policy.mjs'
import {projectInspector} from '../src/project-isolation.mjs'
import {fixture,replay} from '../tools/project-isolation.mjs'

function environment(t,unresolved=false){
  const temp=mkdtempDisposableSync(join(tmpdir(),'切替 回帰-'))
  t.after(()=>temp.remove())
  const a=fixture(temp.path,'a'),b=fixture(temp.path,'b','red',1,unresolved)
  const inspect=projectInspector([a.profile,b.profile])
  return {a,b,inspect}
}
function blocked(inspect,input,reason,decision='deny'){
  let calls=0
  const result=inspect(input,()=>calls++)
  assert.equal(calls,0)
  assert.equal(result.decision,decision)
  assert.equal(result.reason,reason)
  assert.equal(result.humanAcceptance,'pending')
  assert.equal(result.startNextSprint,false)
  return result
}
function revise({profile},history){
  const file=join(profile.root,'history.json')
  writeFileSync(file,JSON.stringify(history))
  return projectInspector([{...profile,historyHash:digest(readFileSync(file))}])
}

test('A01 案件・担当チーム・スプリントの切替を再試行し、証跡と後続呼出しを照合',()=>{
  const result=replay()
  const json=JSON.stringify(result,null,2)+'\n'
  assert.equal(result.release,release)
  assert.equal(json,readFileSync(join(base,'evidence/project-isolation.json'),'utf8'))
  assert.doesNotMatch(json,/BEGIN .*KEY|案件分離 A01-|"signature"|"registry"|"root"|"pem"|demo-only|ba-1/)
  assert.deepEqual(result.counts,{handoff:9,deny:15,hold:3})
  assert.equal(result.blockedCalls,0)
  assert.equal(new Set(result.runs.map(r=>r.name)).size,27)
  assert.deepEqual(result.effective.b.denyTools,['agent','webfetch','websearch'])
  assert.equal(result.effective.b.parallel,'off')
  assert.deepEqual(result.outcomes,[['1234','12340000'],['000000001234','000012340000']])
  assert.deepEqual(result.runs.slice(0,3).map(r=>r.hook),['neutral','deny','neutral'])
  const ok=result.runs.filter(r=>r.decision==='handoff')
  assert.deepEqual(ok.map(r=>r.project+'-'+r.team+'-'+r.sprint),
    ['a-red-1','b-red-1','a-red-1','b-blue-1','b-red-1','b-red-2','b-red-1','b-red-1','a-red-1'])
})

test('A01 登録の重複、入れ子、他案件内の承認者一覧、対象範囲の取り違えを拒否',t=>{
  const {a,b,inspect}=environment(t)
  for(const override of [
    {project:a.profile.project},{root:a.profile.root},{root:join(a.profile.root,'src')},
    {registry:a.profile.registry},{registry:join(a.profile.root,'history.json')},
    {layers:{...b.profile.layers,sprint:null}},{team:null},{sprint:'1'}
  ])assert.throws(()=>projectInspector([a.profile,{...b.profile,...override}]),/登録|重複/)
  for(const override of [{project:'c'},{team:'blue'},{sprint:2}]){
    const input={...b.input,...override}
    blocked(inspect,input,'workspace-mismatch')
    blocked(projectInspector([{...b.profile,...override}]),input,'scope-mismatch')
  }
  assert.equal(inspect(a.input).decision,'handoff')
})

test('A01 4階層の削除、上位制約の緩和、正規化後の値が変わらない原本変更を検出',t=>{
  const {b,inspect}=environment(t)
  const {root}=b.input
  const initial=loadPolicy(root)
  for(const level of levels){
    const file=join(root,'.ai-se','policies',level+'.json')
    const original=readFileSync(file)
    unlinkSync(file)
    blocked(inspect,b.input,'missing-layer')
    writeFileSync(file,original+' ')
    b.profile.layers[level]=digest(readFileSync(file))
    assert.deepEqual(loadPolicy(root),initial)
    blocked(inspect,b.input,'layer-mismatch')
    writeFileSync(file,original)
    assert.equal(inspect(b.input).decision,'handoff')
  }
  const file=join(root,'.ai-se','policies','sprint.json')
  for(const change of [{classes:['private']},{commands:['node --version']},{parallel:'active'},
    {destinations:['https://example.invalid']},{packages:['sample@1']}]){
    writeFileSync(file,JSON.stringify(change))
    blocked(inspect,b.input,'policy-conflict')
  }
})

test('A01 同一内容でもハードリンクで共有した基準・差分・規約を拒否。独立した複製に戻して復帰',t=>{
  const {a,b,inspect}=environment(t)
  for(const file of ['src/member.mjs','v2.diff','.ai-se/policies/organization.json']){
    const left=join(a.input.root,file),right=join(b.input.root,file)
    unlinkSync(right)
    linkSync(left,right)
    blocked(inspect,a.input,'invalid-input')
    blocked(inspect,b.input,'invalid-input')
    unlinkSync(right)
    copyFileSync(left,right)
    assert.equal(inspect(b.input).decision,'handoff')
  }
})

test('A01 未解決の照会・矛盾は単独でも保留。照会を取り除いた履歴への差し替えを検出',t=>{
  const {a,b,inspect}=environment(t,true)
  const history=read(join(b.input.root,'history.json'))
  for(const key of ['questions','conflicts']){
    const next=structuredClone(history)
    const first=next.revisions[0]
    if(key==='questions')first.questions=[]
    else first.ledger.conflicts=[]
    next.revisions[1].prior=revisionId(first)
    const result=blocked(revise(b,next),b.input,'human-resolution-required','hold')
    assert.equal(result[key],0)
    assert.equal(result.questions+result.conflicts,1)
    assert.doesNotMatch(JSON.stringify(result),/8桁|12桁|ba-1/)
  }
  history.revisions.shift()
  history.revisions[0].prior=null
  revise(b,history)
  blocked(inspect,b.input,'history-mismatch')
  assert.equal(inspect(a.input).decision,'handoff')
})

test('A01 現行の台帳だけでは引き継げても、旧仕様の指摘を再確認していなければ保留',t=>{
  const {b}=environment(t,true)
  const history=read(join(b.input.root,'history.json'))
  const [first,last]=history.revisions
  first.questions=[]
  first.ledger.conflicts=[]
  first.ledger.attempts.pop()
  first.ledger.handoff.revision=read(join(b.input.root,'prior-review-1.json')).revision
  last.prior=revisionId(first)
  const inspect=revise(b,history)
  assert.ok(compact(b.input.root,history).blockers.some(s=>s.includes('旧仕様からの未再確認')))
  blocked(inspect,b.input,'story-incomplete','hold')
})

test('A01 失効・権限変更・旧鍵・署名不在は後続なし。正常な呼出し中の失敗を拒否に偽装しない',t=>{
  const {a,b,inspect}=environment(t)
  const {receipt}=a.input
  blocked(inspect,{...a.input,receipt:null},'approval-required','hold')
  blocked(inspect,{...a.input,pem:b.input.pem},'approval-mismatch')
  blocked(inspect,{...a.input,receipt:{...receipt,expires:receipt.at}},'approval-mismatch')
  assert.throws(()=>inspect(a.input,()=>{throw Error('後続で失敗')}),/後続で失敗/)
  const {registry}=a.profile
  const changed=read(registry)
  changed.grants[0].active=false
  writeFileSync(registry,JSON.stringify(changed))
  blocked(inspect,a.input,'authority-mismatch')
  const updated=projectInspector([{...a.profile,registryHash:digest(readFileSync(registry))}])
  blocked(updated,a.input,'approval-mismatch')
})

test('A01 案件フォルダーを入れ替えても同一ストーリーの再利用を拒否',t=>{
  const {a,b,inspect}=environment(t)
  renameSync(a.input.root,a.input.root+'-save')
  renameSync(b.input.root,a.input.root)
  blocked(inspect,a.input,'layer-mismatch')
  blocked(inspect,b.input,'invalid-input')
})

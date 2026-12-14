import test from 'node:test'
import assert from 'node:assert/strict'
import {copyFileSync,linkSync,mkdtempDisposableSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {revisionId} from '../src/continuity.mjs'
import {base} from '../src/distribution.mjs'
import {digest,loadPolicy,read} from '../src/policy.mjs'
import {projectInspector} from '../src/project-isolation.mjs'
import {fixture,replay} from '../tools/project-isolation.mjs'

function environment(t,unresolved=false){
  const temp=mkdtempDisposableSync(join(tmpdir(),'切替 回帰-'))
  t.after(()=>temp.remove())
  const a=fixture(temp.path,'a'),b=fixture(temp.path,'b',unresolved)
  const inspect=projectInspector([a.profile,b.profile])
  return {a,b,inspect}
}
function blocked(inspect,input,reason,decision='deny'){
  let calls=0
  const result=inspect(input,()=>calls++)
  assert.equal(calls,0)
  assert.equal(result.decision,decision)
  assert.equal(result.reason,reason)
  return result
}

test('A01 合成試行を再現し、拒否・保留後の処理と証跡への鍵・一時パスの混入を検査',()=>{
  const result=replay()
  const json=JSON.stringify(result,null,2)+'\n'
  assert.equal(json,readFileSync(join(base,'evidence/project-isolation.json'),'utf8'))
  assert.doesNotMatch(json,/BEGIN .*KEY|案件分離 A01-|"signature"|"registry"|"root"|"pem"/)
  assert.deepEqual(result.counts,{handoff:5,deny:10,hold:3})
  assert.equal(result.blockedCalls,0)
  assert.deepEqual(result.effective.b.denyTools,['webfetch','websearch','agent'])
  assert.equal(result.effective.b.parallel,'off')
  assert.deepEqual(result.outcomes[1],['000000001234','000012340000'])
  assert.deepEqual(result.runs.slice(0,3).map(r=>r.project),['a','b','a'])
})

test('A01 登録の重複、入れ子、他案件内の外部承認者一覧を拒否',t=>{
  const {a,b,inspect}=environment(t)
  for(const override of [
    {project:a.profile.project},{root:a.profile.root},{root:join(a.profile.root,'src')},
    {registry:a.profile.registry},{registry:join(a.profile.root,'history.json')},
    {layers:{...b.profile.layers,sprint:null}}
  ])assert.throws(()=>projectInspector([a.profile,{...b.profile,...override}]),/登録|重複/)
  blocked(inspect,{...a.input,project:'unknown'},'workspace-mismatch')
  blocked(inspect,{...a.input,root:b.input.root},'workspace-mismatch')
  assert.equal(inspect(a.input).decision,'handoff')
})

test('A01 4階層の削除、上位規約の緩和、実効値の変わらない原本変更を検出',t=>{
  const {b,inspect}=environment(t)
  const {root}=b.input
  const initial=loadPolicy(root)
  for(const level of ['organization','customer','project','sprint']){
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

test('A01 同じ差分・基準でも案件間のハードリンクは許さず、独立した複製に戻して復帰',t=>{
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

test('A01 未解決の照会・矛盾は別々でも保留。照会を取り除いた一式への差し替えを検出',t=>{
  const {a,b,inspect}=environment(t,true)
  const file=join(b.input.root,'history.json')
  const history=read(file)
  const revise=data=>{
    writeFileSync(file,JSON.stringify(data))
    return projectInspector([{...b.profile,historyHash:digest(readFileSync(file))}])
  }
  for(const key of ['questions','conflicts']){
    const next=structuredClone(history)
    const first=next.revisions[0]
    if(key==='questions')first.questions=[]
    else first.ledger.conflicts=[]
    next.revisions[1].prior=revisionId(first)
    const result=blocked(revise(next),b.input,'human-resolution-required','hold')
    assert.equal(result[key],0)
    assert.equal(result.questions+result.conflicts,1)
    assert.doesNotMatch(JSON.stringify(result),/8桁|12桁|ba-1/)
  }
  history.revisions.shift()
  history.revisions[0].prior=null
  revise(history)
  blocked(inspect,b.input,'history-mismatch')
  assert.equal(inspect(a.input).decision,'handoff')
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

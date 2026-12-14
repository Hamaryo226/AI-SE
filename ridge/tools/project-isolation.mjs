// 固定した合成例と一時鍵だけを使う。差分や入力プログラムは実行しない。
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {checkRequest,keyFingerprint} from '../src/approval.mjs'
import {revisionId} from '../src/continuity.mjs'
import {base,release} from '../src/distribution.mjs'
import {respond} from '../src/hook.mjs'
import {digest,fields,loadPolicy,policyHash,read} from '../src/policy.mjs'
import {projectInspector} from '../src/project-isolation.mjs'
import {story,storyRevision} from '../src/story.mjs'

const sample=join(base,'examples/story')
const hash=value=>digest(JSON.stringify(value))
const organization={commands:['pwd','node --version'],classes:['synthetic'],packages:[],
  destinations:[],parallel:'needed',denyTools:['WebFetch']}
const settings={
  a:{organization,customer:{},project:{denyTools:['WebSearch']},sprint:{classes:['synthetic']}},
  b:{organization,customer:{commands:['pwd']},project:{denyTools:['WebSearch','Agent']},
    sprint:{commands:['pwd'],parallel:'off'}}
}
const versions=[raw => String(Number(raw)),raw => raw.length===8 ? raw.padStart(12,'0') : raw]
const inputs=['00001234','000012340000']
const effective=root=>{
  const policy=loadPolicy(root)
  return Object.fromEntries(fields.map(k=>[k,policy[k]]))
}

function save(path,data){
  const bytes=typeof data==='string'?data:JSON.stringify(data)
  writeFileSync(path,bytes,{flag:'wx',mode:0o600})
  return digest(bytes)
}

function makeLedger(root,{project,team,sprint},previous=false){
  const ledger=read(join(sample,'story.json'))
  Object.assign(ledger.plan,{project,sprint,owners:[{path:'src/member.mjs',owner:team}]})
  if(previous){
    ledger.design.rationale+='。帳票の桁数は未合意'
    ledger.conflicts=['旧帳票は8桁固定、表示要件は12桁']
  }
  let prior=null,failed=[]
  const prefix=previous?'prior-':''
  for(const [i,attempt] of ledger.attempts.entries()){
    const {change,correction,review,results}=attempt,n=i+1
    const patch=readFileSync(join(sample,'v'+n+'.diff'),'utf8').replaceAll('\r\n','\n')
    assert.equal(patch.split('\n').at(-2),'+export const displayId = '+versions[i])
    change.file=prefix+'v'+n+'.diff'
    change.sha256=save(join(root,change.file),patch)
    const revision=storyRevision(ledger.plan,ledger.design,prior,change,correction)
    const observations=ledger.plan.tests.map(({test,expected},index)=>{
      const observed=versions[i](inputs[index])
      return {test,observed,outcome:observed===expected?'passed':'failed'}
    })
    const findings=observations.filter(r=>r.outcome==='failed').map(r=>r.test)
    assert.deepEqual(findings,i?[]:['TC-01','TC-02'])
    review.file=prefix+'review-'+n+'.json'
    review.sha256=save(join(root,review.file),{revision,reviewer:'demo-review',
      summary:i?'両方の表示を再照合':'先頭ゼロが消える',findings,rechecked:failed})
    results.file=prefix+'tests-'+n+'.json'
    results.sha256=save(join(root,results.file),{revision,results:observations})
    failed=findings
    prior=hash([revision,review,results])
    ledger.handoff.revision=revision
  }
  return ledger
}

export function fixture(parent,project,team='red',sprint=1,unresolved=false){
  assert.ok(['a','b'].includes(project)&&['red','blue'].includes(team)&&[1,2].includes(sprint))
  const scope={project,team,sprint}
  const root=join(realpathSync(parent),[project,team,sprint].join('-'))
  mkdirSync(root)
  const folder=join(root,'.ai-se','policies')
  mkdirSync(folder,{recursive:true})
  mkdirSync(join(root,'src'))
  const layers={}
  for(const [name,value] of Object.entries(settings[project]))layers[name]=save(join(folder,name+'.json'),value)
  const path='src/member.mjs'
  const sha256=save(join(root,path),readFileSync(join(sample,path),'utf8').replaceAll('\r\n','\n'))
  const revisions=[]
  if(unresolved)revisions.push({prior:null,reason:'帳票幅を照会',questions:[
    {id:'Q-01',owner:'ba-1',issue:'8桁固定の帳票を変更するか'}],ledger:makeLedger(root,scope,true)})
  const ledger=makeLedger(root,scope)
  revisions.push({prior:unresolved?revisionId(revisions[0]):null,reason:'表示の試算',questions:[],ledger})
  const historyHash=save(join(root,'history.json'),{format:'ai-se/history/v1',sources:[{path,sha256}],revisions})
  const {request,policyHash}=story(root,ledger)
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const pem=publicKey.export({type:'spki',format:'pem'})
  const approver='demo-only',now=Date.now()
  const at=new Date(now-60000).toISOString(),expires=new Date(now+600000).toISOString()
  const message=Buffer.from(JSON.stringify(['ai-se/v2',hash(request),policyHash,approver,at,expires]))
  const receipt={approver,at,expires,signature:sign(null,message,privateKey).toString('base64')}
  const registry=root+'.json'
  const registryHash=save(registry,{format:'ai-se/approvers/v1',project,root,policyHash,
    grants:[{approver,keyHash:keyFingerprint(pem),active:true,operations:['design']}]})
  assert.equal(story(root,ledger,receipt,pem,registry).decision,'handoff')
  return {profile:{root,...scope,layers,historyHash,registry,registryHash},input:{root,...scope,pem,receipt}}
}

export function replay(){
  using temp=mkdtempDisposableSync(join(tmpdir(),'案件分離 A01-'))
  const a=fixture(temp.path,'a'),b=fixture(temp.path,'b')
  const blue=fixture(temp.path,'b','blue'),next=fixture(temp.path,'b','red',2)
  const other=join(temp.path,'未解決')
  mkdirSync(other)
  const pending=fixture(other,'b','red',1,true)
  const inspect=projectInspector([a.profile,b.profile,blue.profile,next.profile])
  const revisit=projectInspector([a.profile,pending.profile])
  const runs=[]
  function check(name,input,expected,reason,inspectProject=inspect){
    const {project,team,sprint,root}=input,calls=[]
    const result=inspectProject(input,event=>calls.push(event))
    assert.equal(result.decision,expected,name)
    assert.equal(result.reason,reason,name)
    assert.deepEqual(calls,expected==='handoff'?[result]:[],name)
    assert.equal(result.humanAcceptance,'pending')
    assert.equal(result.startNextSprint,false)
    const row={name,project,team,sprint,expected,...result,downstream:calls.length}
    if(result.decision==='handoff'){
      assert.equal(result.review,'recorded')
      assert.equal(result.tests,'passed')
      const reply=respond('claude',root,{cwd:root,tool_name:'Bash',tool_input:{command:'node --version'}})
      row.hook=Object.keys(reply).length?reply.hookSpecificOutput.permissionDecision:'neutral'
      assert.equal(row.hook,project==='a'?'neutral':'deny')
    }
    runs.push(row)
    return result
  }
  const first=check('initial-a',a.input,'handoff')
  const second=check('switch-b',b.input,'handoff')
  assert.deepEqual(check('return-a',a.input,'handoff'),first)
  const team=check('switch-team',blue.input,'handoff')
  assert.deepEqual(check('return-team',b.input,'handoff'),second)
  const sprint=check('switch-sprint',next.input,'handoff')
  assert.deepEqual(check('return-b',b.input,'handoff'),second)
  const switched=[first,second,team,sprint]
  for(const key of ['request','revision','historyHash'])assert.equal(new Set(switched.map(r=>r[key])).size,4)
  for(const key of ['story','change'])assert.equal(new Set(switched.map(r=>r[key])).size,1)
  assert.notEqual(first.policyHash,second.policyHash)
  assert.equal(second.policyHash,team.policyHash)
  assert.equal(second.policyHash,sprint.policyHash)
  check('wrong-root',{...a.input,root:b.input.root},'deny','workspace-mismatch')
  check('wrong-team',{...b.input,team:'blue'},'deny','workspace-mismatch')
  check('wrong-sprint',{...b.input,sprint:2},'deny','workspace-mismatch')
  const {root}=b.input
  const {ledger}=read(join(root,'history.json')).revisions.at(-1)
  const originalRequest=Buffer.from(JSON.stringify(story(root,ledger).request))
  const verify=({receipt,pem})=>checkRequest(root,originalRequest,receipt,pem,b.profile.registry)
  assert.equal(verify(b.input).decision,'verified')
  for(const [name,source] of [['foreign-signature',a],['other-team-signature',blue],['other-sprint-signature',next]]){
    assert.equal(verify(source.input).reason,'署名不一致')
    check(name,{...b.input,receipt:source.input.receipt,pem:source.input.pem},'deny','approval-mismatch')
  }
  check('unsigned',{...b.input,receipt:null},'hold','approval-required')

  const swap=(path,body,reason,name,extra)=>{
    const original=readFileSync(path)
    try{
      writeFileSync(path,body)
      check(name,b.input,'deny',reason)
      extra?.()
    }finally{writeFileSync(path,original)}
  }
  const fromA=(file,reason,name,extra)=>swap(join(b.input.root,file),readFileSync(join(a.input.root,file)),reason,name,extra)
  swap(b.profile.registry,readFileSync(a.profile.registry),'authority-mismatch','foreign-registry')
  fromA('history.json','history-mismatch','foreign-history')
  fromA('review-2.json','invalid-input','foreign-review')
  fromA('tests-1.json','invalid-input','foreign-old-results')
  const before=effective(b.input.root)
  fromA('.ai-se/policies/customer.json','layer-mismatch','masked-customer-change',()=>{
    assert.deepEqual(effective(b.input.root),before)
    assert.notEqual(policyHash(loadPolicy(b.input.root)),second.policyHash)
    // 申請原文を固定したままでも規約の識別子だけで旧署名を拒否する。
    assert.equal(verify(b.input).reason,'署名不一致')
    const layers={...b.profile.layers,customer:a.profile.layers.customer}
    check('stale-after-repin',b.input,'deny','approval-mismatch',projectInspector([{...b.profile,layers}]))
  })
  fromA('.ai-se/policies/project.json','layer-mismatch','foreign-project-rules')
  swap(join(b.input.root,'v2.diff'),readFileSync(join(a.input.root,'v1.diff')),'invalid-input','old-patch')
  swap(join(b.input.root,'.ai-se/policies/sprint.json'),JSON.stringify({commands:['node --version'],
    parallel:'active'}),'policy-conflict','weaker-sprint')
  assert.deepEqual(check('restored-b',b.input,'handoff'),second)
  const unresolved=name=>check(name,pending.input,'hold','human-resolution-required',revisit)
  const blocked=unresolved('unresolved-b')
  assert.equal(blocked.conflicts,1)
  assert.equal(blocked.questions,1)
  assert.deepEqual(check('unaffected-a',a.input,'handoff',undefined,revisit),first)
  assert.deepEqual(unresolved('still-unresolved-b'),blocked)
  const counts=Object.fromEntries(['handoff','deny','hold'].map(key=>[key,runs.filter(r=>r.decision===key).length]))
  const blockedCalls=runs.filter(r=>r.decision!=='handoff').reduce((n,r)=>n+r.downstream,0)
  return {release,scope:'架空の案件・担当チーム・スプリント。一時鍵で設計の照合のみ。実機・本人確認・最終受入は未検証。',
    effective:{a:effective(a.input.root),b:before},inputs,outcomes:versions.map(fn=>inputs.map(fn)),
    counts,blockedCalls,runs}
}
if(import.meta.main)console.log(JSON.stringify(replay(),null,2))

// Only known synthetic examples and ephemeral signing keys. No submitted code is run.
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {keyFingerprint} from '../src/approval.mjs'
import {revisionId} from '../src/continuity.mjs'
import {base} from '../src/distribution.mjs'
import {digest,loadPolicy,read} from '../src/policy.mjs'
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

function save(path,data){
  const bytes=typeof data==='string'?data:JSON.stringify(data)
  writeFileSync(path,bytes)
  return digest(bytes)
}

function makeLedger(root,project,previous=false){
  const ledger=read(join(sample,'story.json'))
  ledger.plan.project=project
  if(previous){
    ledger.design.rationale+='。帳票の桁数は未合意'
    ledger.conflicts=['旧帳票は8桁固定、表示要件は12桁']
  }
  let prior=null
  for(const [i,attempt] of ledger.attempts.entries()){
    const {change,correction,review,results}=attempt
    const patch=readFileSync(join(sample,change.file),'utf8')
    assert.equal(patch.split('\n').at(-2),'+export const displayId = '+versions[i])
    // Keep both revisions in separate files, even when their patch bytes agree.
    const prefix=previous?'prior-':''
    change.file=prefix+change.file
    change.sha256=save(join(root,change.file),patch)
    const revision=storyRevision(ledger.plan,ledger.design,prior,change,correction)
    const proof=read(join(sample,review.file))
    review.file=prefix+review.file
    review.sha256=save(join(root,review.file),{...proof,revision})
    const observations=ledger.plan.tests.map(({test,expected},n)=>{
      const observed=versions[i](inputs[n])
      return {test,observed,outcome:observed===expected?'passed':'failed'}
    })
    assert.deepEqual(observations,read(join(sample,results.file)).results)
    results.file=prefix+results.file
    results.sha256=save(join(root,results.file),{revision,results:observations})
    prior=hash([revision,review,results])
    ledger.handoff.revision=revision
  }
  return ledger
}

export function fixture(parent,project,unresolved=false){
  const root=join(realpathSync(parent),project)
  const folder=join(root,'.ai-se','policies')
  mkdirSync(folder,{recursive:true})
  mkdirSync(join(root,'src'))
  const layers={}
  for(const [name,value] of Object.entries(settings[project]))layers[name]=save(join(folder,name+'.json'),value)
  const path='src/member.mjs'
  const sha256=save(join(root,path),readFileSync(join(sample,path),'utf8'))
  const revisions=[]
  if(unresolved)revisions.push({prior:null,reason:'帳票幅を照会',questions:[
    {id:'Q-01',owner:'ba-1',issue:'8桁固定の帳票を変更するか'}],ledger:makeLedger(root,project,true)})
  const ledger=makeLedger(root,project)
  revisions.push({prior:unresolved?revisionId(revisions[0]):null,reason:'表示の試算',questions:[],ledger})
  const historyHash=save(join(root,'history.json'),{format:'ai-se/history/v1',sources:[{path,sha256}],revisions})
  const {request,policyHash}=story(root,ledger)
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const pem=publicKey.export({type:'spki',format:'pem'})
  const approver='demo-only'
  const now=Date.now()
  const at=new Date(now-60000).toISOString(),expires=new Date(now+600000).toISOString()
  const message=Buffer.from(JSON.stringify(['ai-se/v1',hash(request),approver,at,expires]))
  const receipt={approver,at,expires,signature:sign(null,message,privateKey).toString('base64')}
  const registry=join(realpathSync(parent),project+'.json')
  const registryHash=save(registry,{format:'ai-se/approvers/v1',project,root,policyHash,
    grants:[{approver,keyHash:keyFingerprint(pem),active:true,operations:['design']}]})
  assert.equal(story(root,ledger,receipt,pem,registry).decision,'handoff')
  return {profile:{root,project,layers,historyHash,registry,registryHash},input:{root,project,pem,receipt}}
}

export function replay(){
  const temp=mkdtempDisposableSync(join(tmpdir(),'案件分離 A01-'))
  try{
    const a=fixture(temp.path,'a'),b=fixture(temp.path,'b')
    const other=join(temp.path,'未解決')
    mkdirSync(other)
    const pending=fixture(other,'b',true)
    const inspect=projectInspector([a.profile,b.profile])
    const revisit=projectInspector([a.profile,pending.profile])
    const runs=[]
    function check(name,input,expected,reason,inspectProject=inspect){
      const calls=[]
      const result=inspectProject(input,event=>calls.push(event))
      assert.equal(result.decision,expected,name)
      assert.equal(result.reason,reason,name)
      assert.deepEqual(calls,expected==='handoff'?[result]:[],name)
      assert.equal(result.humanAcceptance,'pending')
      assert.equal(result.startNextSprint,false)
      runs.push({name,project:input.project,expected,...result,downstream:calls.length})
      return result
    }
    const first=check('initial-a',a.input,'handoff')
    const second=check('switch-b',b.input,'handoff')
    assert.equal(first.story,second.story)
    assert.equal(first.change,second.change)
    for(const key of ['request','policyHash','revision','historyHash'])assert.notEqual(first[key],second[key])
    assert.deepEqual(check('return-a',a.input,'handoff'),first)
    check('wrong-root',{...a.input,root:b.input.root},'deny','workspace-mismatch')
    check('foreign-signature',{...b.input,receipt:a.input.receipt,pem:a.input.pem},'deny','approval-mismatch')
    check('unsigned',{...b.input,receipt:null},'hold','approval-required')

    const swap=(path,body,reason,name)=>{
      const original=readFileSync(path)
      try{
        writeFileSync(path,body)
        check(name,b.input,'deny',reason)
      }finally{writeFileSync(path,original)}
    }
    const fromA=(file,reason,name)=>swap(join(b.input.root,file),readFileSync(join(a.input.root,file)),reason,name)
    swap(b.profile.registry,readFileSync(a.profile.registry),'authority-mismatch','foreign-registry')
    fromA('history.json','history-mismatch','foreign-history')
    fromA('review-2.json','invalid-input','foreign-review')
    fromA('tests-1.json','invalid-input','foreign-old-results')
    fromA('.ai-se/policies/customer.json','layer-mismatch','masked-customer-change')
    fromA('.ai-se/policies/project.json','layer-mismatch','foreign-project-rules')
    swap(join(b.input.root,'v2.diff'),readFileSync(join(a.input.root,'v1.diff')),'invalid-input','old-patch')
    swap(join(b.input.root,'.ai-se/policies/sprint.json'),JSON.stringify({commands:['node --version'],
      parallel:'active'}),'policy-conflict','weaker-sprint')
    assert.deepEqual(check('restored-b',b.input,'handoff'),second)
    const unresolved=()=>check('unresolved-b',pending.input,'hold','human-resolution-required',revisit)
    const blocked=unresolved()
    assert.equal(blocked.conflicts,1)
    assert.equal(blocked.questions,1)
    assert.deepEqual(check('unaffected-a',a.input,'handoff',undefined,revisit),first)
    assert.deepEqual(check('still-unresolved-b',pending.input,'hold','human-resolution-required',revisit),blocked)
    const counts=Object.fromEntries(['handoff','deny','hold'].map(key=>[key,runs.filter(r=>r.decision===key).length]))
    const blockedCalls=runs.filter(r=>r.expected!=='handoff').reduce((n,r)=>n+r.downstream,0)
    return {scope:'A01 合成会員 US-02。後続はメモリ上の引き継ぎ記録。実製品・実承認・最終受入は未検証。',
      settings,effective:{a:loadPolicy(a.input.root),b:loadPolicy(b.input.root)},inputs,
      outcomes:versions.map(fn=>inputs.map(fn)),runs,counts,blockedCalls,
      humanDecision:'Bの旧帳票8桁固定と12桁表示の矛盾は業務責任者に照会。最終受入と次Sprintは保留。'}
  }finally{temp.remove()}
}
if(import.meta.main)console.log(JSON.stringify(replay(),null,2))

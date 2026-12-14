import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {cpSync,mkdirSync,mkdtempDisposableSync,realpathSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read,digest,loadPolicy} from '../src/policy.mjs'
import {policyIdentity,keyFingerprint,checkRequest} from '../src/approval.mjs'
import {story} from '../src/story.mjs'
import {checkpoint,resume} from '../src/continuity.mjs'
import {review} from '../relay/review.mjs'

const organization={commands:['pwd','node --version'],parallel:'needed'}
const customer={commands:['pwd'],parallel:'off'}
const layers={organization,customer,sprint:customer}
const save=(file,data)=>writeFileSync(file,JSON.stringify(data))

function fixture(t,initial=layers){
  const area=mkdtempDisposableSync(join(tmpdir(),'規約と再開-'))
  t.after(()=>area.remove())
  const dir=join(realpathSync(area.path),'sample')
  cpSync(join(base,'examples/story'),dir,{recursive:true})
  const folder=join(dir,'.ai-se/policies')
  mkdirSync(folder,{recursive:true})
  function replace(level,value){
    const path=join(folder,level+'.json')
    if(value===undefined)unlinkSync(path)
    else save(path,value)
  }
  for(const [level,value] of Object.entries(initial))replace(level,value)
  const ledger=read(join(dir,'story.json'))
  const report=(...args)=>story(dir,ledger,...args)
  const args=[dir,join(dir,'history.json'),join(area.path,'memo.json')]
  const {sha256}=checkpoint(...args)
  const spec=join(area.path,'spec.json')
  save(spec,{...read(join(base,'relay/examples/spec.json')),checkpoint:sha256})
  const restore=()=>resume(...args,sha256)
  const template=()=>review('template',...args,sha256,spec)
  return {dir,folder,replace,report,restore,template,registry:join(area.path,'authority.json')}
}

// The customer's and sprint's restrictions overlap. The effective permissions
// alone cannot identify which layer was added, removed or edited.
for(const [label,level,next] of [
  ['組織の許可縮小','organization',{...organization,commands:['pwd']}],
  ['顧客の制約解除','customer',{}],
  ['空の案件規約を追加','project',{}],
  ['スプリント規約を削除','sprint',undefined]
]){
  test('A01 A07 実効値が同じでも中断時の規約を区別する '+label,t=>{
    const {dir,replace,report,restore,template}=fixture(t)
    const before=report(),memo=restore(),draft=template()
    assert.equal(memo.policyHash,before.policyHash)
    for(let i=0;i<2;i++){
      replace(level,next)
      const {commands,parallel,conflicts}=loadPolicy(dir)
      assert.deepEqual({commands,parallel,conflicts},{...customer,conflicts:[]})
      const current=report()
      assert.equal(current.policyHash,policyIdentity(dir).policyHash)
      assert.notEqual(current.policyHash,before.policyHash)
      assert.notEqual(current.request.revision,before.request.revision)
      assert.throws(restore,/規約/)
      assert.throws(template,/規約/)
      replace(level,layers[level])
      assert.deepEqual(report(),before)
      assert.deepEqual(restore(),memo)
      assert.deepEqual(template(),draft)
    }
  })
}

test('A01 A07 項目と許可一覧の順序・重複・整形だけが異なる規約では同じ申請と要約を使える',t=>{
  const {dir,folder,report,restore,template}=fixture(t,{organization})
  const before=report(),memo=restore(),draft=template()
  const reordered={parallel:'needed',commands:['node --version','pwd','pwd']}
  writeFileSync(join(folder,'organization.json'),JSON.stringify(reordered,null,2)+'\n')
  assert.equal(policyIdentity(dir).policyHash,before.policyHash)
  assert.deepEqual(report(),before)
  assert.deepEqual(restore(),memo)
  assert.deepEqual(template(),draft)
})

test('A01 一時鍵の設計署名は規約版に結び付き、外部台帳だけを更新しても旧署名を再利用できない',t=>{
  const {dir,registry,replace,report}=fixture(t)
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const pem=publicKey.export({format:'pem',type:'spki'})
  const approver='demo-only',at=new Date(Date.now()-60000).toISOString(),expires=new Date(Date.now()+60000).toISOString()
  const grant={approver,keyHash:keyFingerprint(pem),active:true,operations:['design']}
  const register=policyHash=>save(registry,{format:'ai-se/approvers/v1',root:dir,project:'sample',policyHash,grants:[grant]})
  function proof({request,policyHash},legacy=false){
    const bytes=Buffer.from(JSON.stringify(request))
    const prefix=legacy?['ai-se/v1',digest(bytes)]:['ai-se/v2',digest(bytes),policyHash]
    const message=Buffer.from(JSON.stringify([...prefix,approver,at,expires]))
    const signature=sign(null,message,privateKey).toString('base64')
    const receipt={approver,at,expires,signature}
    return {check:()=>checkRequest(dir,bytes,receipt,pem,registry).decision,inspect:()=>report(receipt,pem,registry)}
  }
  const before=report(),original=proof(before)
  register(before.policyHash)
  assert.equal(proof(before,true).check(),'deny')
  assert.equal(original.check(),'verified')
  assert.equal(original.inspect().decision,'handoff')
  replace('customer',{})
  const current=report(),updated=proof(current)
  assert.equal(original.check(),'deny')
  assert.equal(updated.check(),'deny')
  register(current.policyHash)
  assert.equal(original.check(),'deny')
  assert.equal(original.inspect().decision,'hold')
  const result=updated.inspect()
  assert.equal(result.decision,'handoff')
  assert.equal(result.humanAcceptance,'pending')
  assert.equal(result.startNextSprint,false)
  replace('customer',customer)
  register(before.policyHash)
  assert.equal(updated.check(),'deny')
  assert.equal(original.check(),'verified')
})

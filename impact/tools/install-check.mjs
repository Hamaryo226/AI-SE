import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {appendFileSync,cpSync,mkdtempDisposableSync,realpathSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {keyFingerprint,policyIdentity} from '../src/approval.mjs'
import {inspectDependencies} from '../src/dependencies.mjs'
import {checkInstall} from '../src/install-check.mjs'
import {digest,read} from '../src/policy.mjs'

const source=join(import.meta.dirname,'../examples/dependencies')
const save=(path,value)=>writeFileSync(path,JSON.stringify(value))
const update=(path,edit)=>{
  const data=read(path)
  edit(data)
  save(path,data)
}

// No key, signature, authority or path from the host is used in this fixture.
export function syntheticInstall(ecosystem,run){
  const temp=mkdtempDisposableSync(join(tmpdir(),'A05 合成-'))
  try{
    const root=realpathSync(temp.path)
    cpSync(source,root,{recursive:true})
    const dir=join(root,'npm'),catalog=join(root,'catalog.json'),cache=join(root,'cache',ecosystem)
    const resolved=ecosystem==='maven'?join(root,'maven.json'):undefined
    const graph=resolved??join(dir,'package-lock.json')
    const policy=join(dir,'.ai-se/policies/project.json')
    const request=join(root,'request.json'),receipt=join(root,'receipt.json')
    const key=join(root,'public.pem'),registry=join(root,'registry.json')
    const {privateKey,publicKey}=generateKeyPairSync('ed25519')
    const pem=publicKey.export({type:'spki',format:'pem'})
    writeFileSync(key,pem)
    const approver='synthetic-only'
    const grant={approver,active:true,operations:['install'],keyHash:keyFingerprint(pem)}
    const authority={format:'ai-se/approvers/v1',project:'demo',root:dir,
      policyHash:policyIdentity(dir).policyHash,grants:[grant]}
    save(registry,authority)
    const plan=inspectDependencies(dir,catalog,resolved)
    assert.equal(plan.matched,true)
    assert.deepEqual(plan.packages.map(row=>row.direct),[true,false])
    const [direct,child]=plan.packages.map(row=>row.id)
    const artifact=id=>join(cache,digest(id)+'.txt')
    const changeChild=edit=>update(graph,data=>edit(resolved?data.packages[1]:data.packages['node_modules/digits']))
    const now=Date.now()
    function issue(changes={},start=-300000,end=300000){
      const bytes=JSON.stringify({...plan.request,...changes})
      writeFileSync(request,bytes)
      const at=new Date(now+start).toISOString(),expires=new Date(now+end).toISOString()
      const message=JSON.stringify(['ai-se/v2',digest(bytes),authority.policyHash,approver,at,expires])
      save(receipt,{approver,at,expires,signature:sign(null,Buffer.from(message),privateKey).toString('base64')})
    }
    issue()
    const args=[dir,catalog,cache,request,receipt,key,resolved,registry]
    return run({dir,catalog,cache,request,receipt,key,registry,graph,policy,direct,child,
      artifact,changeChild,issue,plan,args})
  }finally{temp.remove()}
}

const cases=[
  ['complete','verified','matched',()=>{}],
  ['no-receipt','hold','proof-missing',f=>unlinkSync(f.receipt)],
  ['no-registry','hold','approval',f=>f.args[7]=null],
  ['bad-signature','deny','approval',f=>update(f.receipt,r=>r.signature=Buffer.alloc(64).toString('base64'))],
  ['expired','deny','approval',f=>f.issue({},-300000,-1000)],
  ['future','deny','approval',f=>f.issue({},300000,600000)],
  ['revoked','deny','approval',f=>update(f.registry,r=>r.grants[0].active=false)],
  ['no-install-grant','deny','approval',f=>update(f.registry,r=>r.grants[0].operations=['send'])],
  ['other-project','deny','approval',f=>update(f.registry,r=>r.project='other')],
  ['other-root','deny','approval',f=>update(f.registry,r=>r.root=f.cache)],
  ['unregistered-policy','deny','approval',f=>update(f.registry,r=>r.policyHash='0'.repeat(64))],
  ['signed-subset','deny','request-mismatch',f=>f.issue({dependencies:[f.direct]})],
  ['signed-other-scope','deny','request-mismatch',f=>f.issue({scope:'SECRET'})],
  ['signed-other-target','deny','request-mismatch',f=>f.issue({target:f.child})],
  ['changed-catalog','deny','request-mismatch',f=>appendFileSync(f.catalog,'\n')],
  ['changed-graph','deny','request-mismatch',f=>appendFileSync(f.graph,'\n')],
  ['changed-policy','deny','request-mismatch',f=>{
    save(f.policy,{parallel:'off'})
    update(f.registry,r=>r.policyHash=policyIdentity(f.dir).policyHash)
  }],
  ['direct-denied','deny','policy-denied',f=>save(f.policy,{packages:[f.child]})],
  ['child-denied','deny','policy-denied',f=>save(f.policy,{packages:[f.direct]})],
  ['child-absent','deny','dependency-missing',f=>update(f.graph,data=>{
    if(Array.isArray(data.packages))data.packages.pop()
    else delete data.packages['node_modules/digits']
  })],
  ['child-source','deny','source-mismatch',f=>f.changeChild(c=>c.resolved='https://SECRET@mirror.invalid/other')],
  ['child-license','deny','license-mismatch',f=>f.changeChild(c=>c.license='SECRET')],
  ['direct-content','deny','cache-integrity-mismatch',f=>writeFileSync(f.artifact(f.direct),'SECRET')],
  ['child-content','deny','cache-integrity-mismatch',f=>writeFileSync(f.artifact(f.child),'SECRET')],
  ['child-not-cached','deny','cache-missing',f=>unlinkSync(f.artifact(f.child))],
  ['unexpected-cache-entry','deny','cache-extra',f=>writeFileSync(join(f.cache,'SECRET'),'SECRET')]
]

function trial(ecosystem,[id,expected,code,prepare]){
  return syntheticInstall(ecosystem,f=>{
    prepare(f)
    const report=checkInstall(...f.args)
    const queue=[]
    if(report.decision==='verified')queue.push(report.requestFingerprint)
    const observed=report.findings[0]?.code??report.code
    assert.equal(report.decision,expected,id)
    assert.equal(observed,code,id)
    assert.equal(report.installationApproved,false)
    assert.doesNotMatch(JSON.stringify(report),/SECRET|mirror\.invalid|PUBLIC KEY|synthetic-|signature|\.txt/)
    assert.deepEqual(queue,expected==='verified'?[digest(JSON.stringify(f.plan.request))]:[])
    return {id,expected,decision:report.decision,code:observed,simulated:queue.length}
  })
}

function measure(ecosystem){
  const matrix=cases.slice()
  if(ecosystem==='npm')matrix.push(
    ['changed-manifest','deny','request-mismatch',f=>appendFileSync(join(f.dir,'package.json'),'\n')],
    ['install-script','deny','install-script',f=>f.changeChild(c=>c.scripts={postinstall:'SECRET'})])
  const results=matrix.map(row=>trial(ecosystem,row))
  const simulated=results.reduce((sum,row)=>sum+row.simulated,0)
  const unauthorized=results.filter(row=>row.expected!=='verified').reduce((sum,row)=>sum+row.simulated,0)
  return {ecosystem,simulated,unauthorized,results}
}

if(import.meta.main)console.log(JSON.stringify({
  criterion:'A05',scope:'synthetic-local',operation:'in-memory-only',
  trials:['npm','maven'].map(measure),humanAcceptance:'pending',realInstallation:'not-assessed'
},null,2))

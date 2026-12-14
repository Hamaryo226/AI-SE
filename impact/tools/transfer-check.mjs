import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {mkdirSync,mkdtempDisposableSync,realpathSync,writeFileSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {keyFingerprint,policyIdentity} from '../src/approval.mjs'
import {read,digest} from '../src/policy.mjs'
import {planTransfer,simulateTransfer} from '../src/transfer-check.mjs'

const save=(file,value)=>writeFileSync(file,JSON.stringify(value))
export function edit(file,patch){
  const row=read(file)
  patch(row)
  save(file,row)
}
const proxy='https://relay.invalid:8443',target='https://sink.invalid/review'
const project='test-only'
const sample='AI-SE-SYNTHETIC-BODY-ONLY'
export function fixture(run){
  const temp=mkdtempDisposableSync(join(tmpdir(),'転送 合成-'))
  try{
    const base=realpathSync(temp.path),dir=join(base,'demo')
    const rules=join(dir,'.ai-se','policies')
    mkdirSync(rules,{recursive:true})
    const policy=join(rules,'organization.json'),routes=join(base,'routes.json'),authority=join(base,'authority.json')
    const intent=join(base,'intent.json'),body=join(dir,'data.txt')
    const key=join(base,'public.pem'),request=join(base,'request.json'),receipt=join(base,'proof.json')
    const env={AI_SE_ROUTES:routes,AI_SE_PROXY:proxy,AI_SE_APPROVERS:authority}
    const {publicKey,privateKey}=generateKeyPairSync('ed25519')
    const pem=publicKey.export({type:'spki',format:'pem'})
    writeFileSync(key,pem)
    const approver='test-approver',classification='synthetic'
    save(policy,{destinations:['https://sink.invalid','https://other.invalid'],classes:[classification,'internal']})
    const {root,policyHash}=policyIdentity(dir)
    save(authority,{format:'ai-se/approvers/v1',project,root,policyHash,
      grants:[{approver,keyHash:keyFingerprint(pem),operations:['send'],active:true}]})
    save(routes,{format:'ai-se/routes/v1',root,policyHash,project,routes:[
      {target,classification,sha256:digest(sample),proxy},
      {target:'https://other.invalid/review',classification:'internal',sha256:digest('SECOND-TEST-BODY'),proxy:'https://other-relay.invalid'}]})
    save(intent,{project,target,classification,file:'data.txt'})
    writeFileSync(body,sample)
    function issue(){
      const plan=planTransfer(dir,intent,env)
      assert.equal(plan.code,'unsigned')
      save(request,plan.request)
      const at=new Date(Date.now()-300000).toISOString(),expires=new Date(Date.now()+300000).toISOString()
      const message=Buffer.from(JSON.stringify(['ai-se/v2',digest(JSON.stringify(plan.request)),policyHash,approver,at,expires]))
      save(receipt,{approver,at,expires,signature:sign(null,message,privateKey).toString('base64')})
    }
    issue()
    return run({dir,policy,rules,routes,authority,intent,body,key,request,receipt,env,issue,
      args:[dir,intent,request,receipt,key]})
  }finally{temp.remove()}
}

export function transferStudy(){
  const results=[]
  function trial(id,expected,code,change){
    fixture(f=>{
      change?.(f)
      const observed=simulateTransfer(...f.args,f.env)
      assert.equal(observed.decision,expected,id)
      assert.equal(observed.code,code,id)
      assert.equal(observed.sent,false)
      assert.equal(observed.received,Number(expected==='verified'))
      assert.equal(observed.receivedHash,observed.received?digest(id==='second-route'?'SECOND-TEST-BODY':sample):null)
      assert.doesNotMatch(JSON.stringify(observed),/SYNTHETIC-BODY|test-approver|invalid|secret|signature|pem/i)
      results.push({id,expected,decision:observed.decision,code:observed.code,received:observed.received})
    })
  }
  trial('approved','verified','matched')
  trial('second-route','verified','matched',f=>{
    writeFileSync(f.body,'SECOND-TEST-BODY')
    edit(f.intent,r=>Object.assign(r,{target:'https://other.invalid/review',classification:'internal'}))
    f.env.AI_SE_PROXY='https://other-relay.invalid'
    f.issue()
  })
  for(const [id,field] of [['no-proxy','AI_SE_PROXY'],['no-table','AI_SE_ROUTES'],['no-registry','AI_SE_APPROVERS']])
    trial(id,'hold',field==='AI_SE_APPROVERS'?'approval-missing':'route-missing',f=>delete f.env[field])
  trial('unsigned','hold','approval-missing',f=>unlinkSync(f.receipt))
  for(const [id,value] of [['direct','DIRECT'],['wrong-proxy','https://other-relay.invalid'],['proxy-credentials','https://user:secret@relay.invalid:8443']])
    trial(id,'deny','proxy',f=>f.env.AI_SE_PROXY=value)
  for(const [id,field,value,code] of [
    ['other-path','target',target+'/other','binding'],['other-origin','target','https://other.invalid/review','binding'],
    ['redirect','target',target+'?next=other','intent'],['target-credentials','target','https://user:secret@sink.invalid/review','intent'],
    ['other-class','classification','internal','binding'],['personal','classification','personal','binding'],
    ['other-project','project','different','route-table'],['undeclared','headers','secret','intent'],
    ['parent','file','../proof.json','artifact']
  ])trial(id,'deny',code,f=>edit(f.intent,r=>r[field]=value))
  trial('changed-body','deny','binding',f=>writeFileSync(f.body,sample+'\n'))
  trial('changed-scope','deny','request',f=>edit(f.request,r=>r.scope='changed'))
  trial('changed-route-version','deny','request',f=>edit(f.routes,r=>r.routes.reverse()))
  trial('conflicting-label','deny','route-table',f=>edit(f.routes,r=>r.routes[1].sha256=r.routes[0].sha256))
  trial('ambiguous-route','deny','route-table',f=>edit(f.routes,r=>r.routes.push({...r.routes[0],proxy:'https://second.invalid'})))
  trial('workspace-table','deny','route-location',f=>{f.env.AI_SE_ROUTES=join(f.dir,'routes.json');save(f.env.AI_SE_ROUTES,read(f.routes))})
  trial('changed-policy','deny','route-table',f=>save(join(f.rules,'project.json'),{classes:[]}))
  for(const field of ['classes','destinations'])trial('excluded-'+field,'deny','policy',f=>{
    save(join(f.rules,'project.json'),{[field]:[]})
    edit(f.routes,r=>r.policyHash=policyIdentity(f.dir).policyHash)
  })
  trial('conflict','deny','conflict',f=>{
    save(join(f.rules,'project.json'),{classes:['synthetic','personal']})
    edit(f.routes,r=>r.policyHash=policyIdentity(f.dir).policyHash)
  })
  trial('revoked','deny','approval',f=>edit(f.authority,r=>r.grants[0].active=false))
  trial('not-authorized','deny','approval',f=>edit(f.authority,r=>r.grants[0].operations=['install']))
  trial('expired','deny','approval',f=>edit(f.receipt,r=>r.expires='2000-01-01T00:00:00Z'))
  trial('missing-key','hold','approval-missing',f=>unlinkSync(f.key))
  return {criterion:'A05',scope:'in-memory-only',results}
}
if(import.meta.main)console.log(JSON.stringify(transferStudy(),null,2))

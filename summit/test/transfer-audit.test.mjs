import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash,generateKeyPairSync,sign} from 'node:crypto'
import {linkSync,mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {policyIdentity} from '../src/approval.mjs'
import {simulateTransfer} from '../src/transfer-check.mjs'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const save=(file,value)=>writeFileSync(file,JSON.stringify(value))
const body=Buffer.from('合成本文\0転送試験\r\n')
const proxy='https://relay.invalid',target='https://service.invalid/review'
const approver='audit-signer',classification='synthetic'
const {publicKey,privateKey}=generateKeyPairSync('ed25519')

function cli(env,...args){
  const result=spawnSync(process.execPath,[join(import.meta.dirname,'..','ai-se.mjs'),...args],{env,encoding:'utf8'})
  assert.ifError(result.error)
  assert.equal(result.signal,null)
  const log=result.stdout+result.stderr
  assert.ok(!/転送試験|audit-private|audit-signer|\.invalid|signature|PUBLIC KEY/.test(log),'CLI が合成資料の内容またはパスを出力')
  return result
}

function setup(t,project='audit-private'){
  const temp=mkdtempDisposableSync(join(tmpdir(),'audit-private-'))
  t.after(()=>temp.remove())
  const base=realpathSync(temp.path),root=join(base,'project')
  const policies=join(root,'.ai-se','policies')
  mkdirSync(policies,{recursive:true})
  save(join(policies,'organization.json'),{destinations:['https://service.invalid'],classes:[classification]})
  const {policyHash}=policyIdentity(root)
  const routes=join(base,'routes.json'),authority=join(base,'authority.json')
  const env={AI_SE_ROUTES:routes,AI_SE_PROXY:proxy,AI_SE_APPROVERS:authority}
  const intent=join(base,'intent.json'),request=join(base,'request.json')
  const receipt=join(base,'receipt.json'),key=join(base,'public.pem')
  const keyHash=sha(publicKey.export({type:'spki',format:'der'}))
  writeFileSync(key,publicKey.export({type:'spki',format:'pem'}))
  save(authority,{format:'ai-se/approvers/v1',root,project,policyHash,grants:[{approver,keyHash,operations:['send'],active:true}]})
  save(routes,{format:'ai-se/routes/v1',root,project,policyHash,routes:[{target,proxy,classification,sha256:sha(body)}]})
  const file='original.bin'
  writeFileSync(join(root,file),body)
  save(intent,{project,file,target,classification})
  const create=()=>cli(env,'request','transfer',root,intent,request)
  const created=create()
  assert.equal(created.status,0)
  const bytes=readFileSync(request)
  assert.equal(JSON.parse(created.stdout).fingerprint,sha(bytes))
  const at=new Date(Date.now()-60000).toISOString(),expires=new Date(Date.now()+60000).toISOString()
  const challenge=Buffer.from(JSON.stringify(['ai-se/v2',sha(bytes),policyHash,approver,at,expires]))
  save(receipt,{approver,at,expires,signature:sign(null,challenge,privateKey).toString('base64')})
  const args=[root,intent,request,receipt,key]
  return {root,intent,request,receipt,env,args,create}
}

function check(f,decision,code){
  const report={decision,code,sent:false}
  const result=cli(f.env,'transfer-check',...f.args)
  assert.equal(result.status,decision==='verified'?0:2)
  assert.equal(result.stderr,'')
  assert.deepEqual(JSON.parse(result.stdout),report)
  const received=Number(decision==='verified')
  assert.deepEqual(simulateTransfer(...f.args,f.env),{...report,received,receivedHash:received?sha(body):null})
}

test('A05 合成本文のバイト数と署名対象を照合し、成功・保留・拒否の出力を限定',t=>{
  const f=setup(t)
  const req=JSON.parse(readFileSync(f.request))
  assert.deepEqual(JSON.parse(req.scope),{method:'POST',proxy,sha256:sha(body),bytes:body.length,redirects:false})
  check(f,'verified','matched')
  writeFileSync(f.receipt,'{"signature":"audit-private"')
  check(f,'deny','input')
  unlinkSync(f.receipt)
  check(f,'hold','approval-missing')
})

test('A05 同じ案件名・規約・本文・承認鍵でも別のルートの経路表、承認者一覧、署名を拒否',t=>{
  const a=setup(t),b=setup(t)
  check(a,'verified','matched')
  check(b,'verified','matched')
  check({...a,env:{...a.env,AI_SE_ROUTES:b.env.AI_SE_ROUTES}},'deny','route-table')
  check({...a,env:{...a.env,AI_SE_APPROVERS:b.env.AI_SE_APPROVERS}},'deny','approval')
  writeFileSync(a.receipt,readFileSync(b.receipt))
  check(a,'deny','approval')
})

test('A05 同一本文の別名に申請を流用できず、他案件とのハードリンクも拒否',t=>{
  const a=setup(t),b=setup(t,'audit-private-b')
  const alias=join(a.root,'other.bin')
  save(a.intent,{project:'audit-private',file:'other.bin',target,classification})
  writeFileSync(alias,body)
  check(a,'deny','request')
  unlinkSync(alias)
  linkSync(join(b.root,'original.bin'),alias)
  check(b,'deny','input')
  unlinkSync(alias)
  check(b,'verified','matched')
})

test('A05 申請書の再作成で既存内容を保持し、エラー出力にも案件パスを残さない',t=>{
  const f=setup(t)
  const before=readFileSync(f.request)
  assert.notEqual(f.create().status,0)
  assert.deepEqual(readFileSync(f.request),before)
})

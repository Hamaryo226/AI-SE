import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import * as fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {digest} from '../src/policy.mjs'
import {base} from '../src/distribution.mjs'
import {checkRequest,keyFingerprint,policyIdentity} from '../src/approval.mjs'

// Ephemeral keys and fabricated roles are confined to the fixture. No actual approvals.
function fixture(t) {
  const root=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'規約 検証-')))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const project=join(root,'案件A'),policies=join(project,'.ai-se/policies')
  fs.mkdirSync(policies,{recursive:true})
  fs.mkdirSync(join(root,'案件B'))
  const write=(file,body)=>fs.writeFileSync(file,JSON.stringify(body))
  write(join(policies,'organization.json'),{packages:['lib@1.0.0'],destinations:['https://proxy.invalid']})
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const pem=publicKey.export({type:'spki',format:'pem'})
  const grant={approver:'test-only',active:true,operations:['send','install','push'],keyHash:keyFingerprint(pem)}
  const registry=join(root,'registry.json')
  const authority={format:'ai-se/approvers/v1',project:'demo',root:project,policyHash:policyIdentity(project).policyHash,grants:[grant]}
  write(registry,authority)
  const request={operation:'send',scope:'synthetic sample',project:'demo',revision:'001',target:'https://proxy.invalid/synthetic',classification:'synthetic'}
  const prepare=(changes={},overrides={})=>{
    const bytes=Buffer.from(JSON.stringify({...request,...changes}))
    const receipt={approver:'test-only',at:'2026-12-01T09:00:00+09:00',expires:'2026-12-03T09:00:00+09:00',...overrides}
    const message=Buffer.from(JSON.stringify(['ai-se/v2',digest(bytes),authority.policyHash,receipt.approver,receipt.at,receipt.expires]))
    receipt.signature=sign(null,message,privateKey).toString('base64')
    return [bytes,receipt,pem]
  }
  const now=Date.parse('2026-12-02T00:00:00Z')
  const run=(changes,overrides)=>checkRequest(project,...prepare(changes,overrides),registry,now)
  return {root,project,policies,registry,authority,grant,now,prepare,write,run}
}
test('A01 正しいテスト署名でも案件、権限、失効、規約の差異を検出する',t=>{
  const {root,project,policies,registry,authority,grant,now,prepare,write,run}=fixture(t)
  assert.equal(run().decision,'verified')
  assert.equal(run({scope:undefined}).decision,'deny')
  assert.equal(run({operation:'push'}).decision,'verified')
  assert.equal(run({operation:'push',target:'https://external.invalid'}).decision,'deny')
  assert.equal(run({operation:'push',classification:'customer'}).decision,'deny')
  write(registry,{...authority,grants:[{...grant,operations:['push']}]})
  assert.equal(run({operation:'push'}).decision,'deny')
  write(registry,authority)
  assert.equal(checkRequest(project,...prepare(),undefined,now).decision,'hold')
  assert.equal(checkRequest(join(root,'案件B'),...prepare(),registry,now).decision,'deny')
  assert.equal(run({project:'different'}).decision,'deny')
  assert.equal(run({operation:'production',classification:undefined}).decision,'deny')
  assert.equal(run({},{approver:'another'}).decision,'deny')
  const inside=join(project,'local.json')
  write(inside,authority)
  assert.equal(checkRequest(project,...prepare(),inside,now).decision,'deny')
  for(const g of [{...grant,active:false},{...grant,keyHash:'0'.repeat(64)},{...grant,operations:['design']}]){
    write(registry,{...authority,grants:[g]})
    assert.equal(run().decision,'deny')
  }
  write(registry,authority)
  write(join(policies,'customer.json'),{denyTools:['Write']})
  assert.equal(run().decision,'deny')
})
test('A05 不正な受領証、期限、URL、許可外の推移依存を拒否する',t=>{
  const {project,registry,now,prepare,run}=fixture(t)
  const [bytes,receipt,pem]=prepare()
  assert.equal(checkRequest(project,bytes,{...receipt,extra:true},pem,registry,now).decision,'deny')
  assert.equal(run({},{at:'2026-02-30T09:00:00Z'}).decision,'deny')
  assert.equal(run({},{at:'2026-01-01'}).decision,'deny')
  assert.equal(run({target:'https://external.invalid/private'}).decision,'deny')
  const install={operation:'install',classification:undefined,target:'lib@1.0.0',dependencies:['lib@1.0.0']}
  assert.equal(run(install).decision,'verified')
  assert.equal(run({...install,dependencies:[...install.dependencies,'child@2.0.0']}).decision,'deny')
})
test('A05 CLIは外部の承認者一覧がない場合の署名検査だけでは成功しない',t=>{
  const {root,project,registry,prepare,write}=fixture(t)
  const [bytes,receipt,pem]=prepare({},{at:new Date(Date.now()-60000).toISOString(),expires:new Date(Date.now()+60000).toISOString()})
  fs.writeFileSync(join(root,'public.pem'),pem)
  write(join(root,'receipt.json'),receipt)
  fs.writeFileSync(join(root,'request.json'),bytes)
  const cli=authority=>spawnSync(process.execPath,[join(base,'ai-se.mjs'),'check',project,'request.json','receipt.json','public.pem'],
    {cwd:root,encoding:'utf8',env:{...process.env,AI_SE_APPROVERS:authority}})
  assert.equal(cli(undefined).status,2)
  const result=cli(registry)
  assert.equal(result.status,0,result.stderr)
  assert.equal(JSON.parse(result.stdout).project,'demo')
  assert.doesNotMatch(result.stdout,/proxy\.invalid|PUBLIC KEY|signature/)
})

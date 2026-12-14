import {createPublicKey} from 'node:crypto'
import {realpathSync, statSync} from 'node:fs'
import {relative,isAbsolute,sep} from 'node:path'
import {parseJson,digest,loadPolicy,policyHash as hashPolicy,assess,controlBytes} from './policy.mjs'

const id=value=>typeof value==='string' && /^[A-Za-z0-9][A-Za-z0-9._@-]{0,127}$/.test(value)
const hash=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)
const operations=['send','install','design','merge','schema','production','push','delivery','publish']
const same=(a,b)=>a.length===b.length&&a.every(v=>b.includes(v))
function check(ok){if(!ok) throw Error('承認設定の形式不正')}

export function keyFingerprint(pem){
  const raw=Buffer.from(pem).toString('utf8').trim()
  check(/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+\r?\n-----END PUBLIC KEY-----$/.test(raw))
  const key=createPublicKey(raw)
  check(key.asymmetricKeyType==='ed25519')
  return digest(key.export({type:'spki',format:'der'}))
}
export function policyIdentity(dir){
  const root=realpathSync(dir)
  check(statSync(root).isDirectory())
  const policy=loadPolicy(root)
  return {root,policyHash:hashPolicy(policy),conflicts:policy.conflicts}
}

// A registry belongs to a protected external runner. This command never signs or executes.
export function checkRequest(dir,bytes,receipt,pem,registryPath,now=Date.now()){
  const root=realpathSync(dir)
  check(statSync(root).isDirectory())
  const policy=loadPolicy(root)
  const verification=assess(policy,bytes,receipt,pem,now)
  if(verification.decision!=='verified')return verification
  const {fingerprint}=verification
  const deny=reason=>({decision:'deny',reason,fingerprint})
  if(!registryPath)return {decision:'hold',reason:'署名一致。承認者の権限を確認できません',fingerprint}
  try{
    const external=path=>{
      const rel=relative(root,path)
      return isAbsolute(rel)||rel.split(sep)[0]==='..'
    }
    check(isAbsolute(registryPath)&&external(registryPath))
    const registryFile=realpathSync(registryPath)
    check(external(registryFile))
    const registry=parseJson(controlBytes(registryPath))
    check(realpathSync(registryPath)===registryFile)
    check(registry.format==='ai-se/approvers/v1' && id(registry.project) &&
      isAbsolute(registry.root) && realpathSync(registry.root)===root && hash(registry.policyHash))
    check(same(Object.keys(registry),['format','project','root','policyHash','grants']))
    const req=parseJson(bytes)
    if(req.project!==registry.project)return deny('案件が一致しません')
    if(registry.policyHash!==hashPolicy(policy))return deny('適用規約が登録版と異なります')
    const relevant=['send','push'].includes(req.operation)?['destinations','classes']:req.operation==='install'?['packages']:[]
    if(policy.conflicts.some(k=>relevant.includes(k.split('.')[1])))return deny('適用規約に競合があります')
    const keyHash=keyFingerprint(pem)
    const {grants}=registry
    check(Array.isArray(grants)&&grants.every(g=>
      same(Object.keys(g),['approver','keyHash','operations','active']) && id(g.approver)&&hash(g.keyHash)&&
      typeof g.active==='boolean'&&Array.isArray(g.operations)&&g.operations.every(op=>operations.includes(op))))
    check(new Set(grants.map(g=>g.keyHash)).size===grants.length)
    const grant=grants.find(g=>g.keyHash===keyHash)
    if(!grant?.active || grant.approver!==receipt.approver || !grant.operations.includes(req.operation) ||
       (req.operation==='push' && !grant.operations.includes('send')))
      return deny('承認者、鍵の有効性または操作権限が不一致です')
    if(hashPolicy(loadPolicy(root))!==registry.policyHash)return deny('検査中に規約が変更されました')
    return {...verification,reason:'署名・案件・規約・操作権限の一致',
      project:req.project,operation:req.operation,approver:receipt.approver,
      at:receipt.at,expires:receipt.expires,policyHash:registry.policyHash,keyHash}
  }catch{return deny('承認者一覧または公開鍵を確認できません')}
}

// Read-only preflight. The only receiver is a private in-memory copy in the synthetic test.
import {lstatSync,realpathSync} from 'node:fs'
import {join,isAbsolute,relative,sep} from 'node:path'
import {controlBytes,digest,parseJson,loadPolicy,policyHash as hashPolicy,assess} from './policy.mjs'
import {checkRequest} from './approval.mjs'

const result=(decision,code)=>({decision,code,sent:false})
const deny=code=>result('deny',code)
const hold=code=>result('hold',code)
const json=JSON.stringify
const fields=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(s)
const local=p=>typeof p==='string'&&p.length>0&&!/^[\\/]{2}/.test(p)
const outside=(root,path)=>{
  const rel=relative(root,path)
  return isAbsolute(rel)||rel.split(sep)[0]==='..'
}
function endpoint(s,proxy=false){
  if(typeof s!=='string'||!/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?(?:\/[a-zA-Z0-9._~-]+)*$/.test(s))return false
  const url=new URL(s)
  return proxy?s===url.origin:s===url.href
}
function payload(root,path){
  if(typeof path!=='string')return
  let file=root
  for(const part of path.split('/')){
    if(!id(part)||part.endsWith('.')||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part))return
    file=join(file,part)
    if(lstatSync(file).isSymbolicLink())return
  }
  return controlBytes(file)
}
function rulesValid(rows){
  if(!Array.isArray(rows)||!rows.length)return false
  const classes=new Map(),destinations=new Set()
  for(const r of rows){
    if(!fields(r,['target','proxy','classification','sha256'])||!endpoint(r.target)||!endpoint(r.proxy,true)||
      !id(r.classification)||typeof r.sha256!=='string'||!/^[a-f0-9]{64}$/.test(r.sha256))return false
    if(classes.has(r.sha256)&&classes.get(r.sha256)!==r.classification)return false
    classes.set(r.sha256,r.classification)
    const key=json([r.target,r.sha256])
    if(destinations.has(key))return false
    destinations.add(key)
  }
  return true
}
function snapshot(dir,intentFile,env){
  if(![dir,intentFile].every(local))return deny('local-files')
  const root=realpathSync(dir)
  const intent=parseJson(controlBytes(intentFile))
  if(!fields(intent,['project','file','target','classification'])||!id(intent.project)||
    !id(intent.classification)||!endpoint(intent.target))return deny('intent')
  const {project,file,target,classification}=intent
  const registry=env.AI_SE_ROUTES
  if(!registry||!env.AI_SE_PROXY)return hold('route-missing')
  if(!local(registry)||!isAbsolute(registry)||!outside(root,registry))return deny('route-location')
  const canonical=realpathSync(registry)
  if(!outside(root,canonical))return deny('route-location')
  const raw=controlBytes(registry)
  if(realpathSync(registry)!==canonical)return deny('route-location')
  const table=parseJson(raw),policy=loadPolicy(root),policyHash=hashPolicy(policy)
  if(!fields(table,['format','project','root','policyHash','routes'])||table.format!=='ai-se/routes/v1'||
    table.root!==root||table.project!==project||table.policyHash!==policyHash||!rulesValid(table.routes))return deny('route-table')
  if(policy.conflicts.some(k=>['classes','destinations'].includes(k.split('.')[1])))return deny('conflict')
  const body=payload(root,file)
  if(!body?.length)return deny('artifact')
  const sha256=digest(body)
  const rule=table.routes.find(r=>r.target===target&&r.sha256===sha256&&r.classification===classification)
  if(!rule)return deny('binding')
  if(rule.proxy!==env.AI_SE_PROXY)return deny('proxy')
  const revision=digest(json(['ai-se/transfer/v1',digest(raw),project,file,target,classification,sha256,rule.proxy,policyHash]))
  const request={project,operation:'send',target,classification,revision,
    scope:json({method:'POST',proxy:rule.proxy,sha256,bytes:body.length,redirects:false})}
  if(assess(policy,Buffer.from(json(request))).decision!=='hold')return deny('policy')
  return {request,body,policyHash}
}

export function planTransfer(dir,intentFile,env=process.env){
  try{
    const data=snapshot(dir,intentFile,env)
    return data.request?{...hold('unsigned'),request:data.request}:data
  }catch{return deny('input')}
}

function inspect(dir,intentFile,requestFile,receiptFile,keyFile,env){
  if(![requestFile,receiptFile,keyFile].every(local))return deny('local-files')
  const data=snapshot(dir,intentFile,env)
  if(!data.request)return data
  const bytes=controlBytes(requestFile)
  if(!bytes?.equals(Buffer.from(json(data.request))))return deny('request')
  const proof=controlBytes(receiptFile),pem=controlBytes(keyFile)
  if(!proof||!pem||!env.AI_SE_APPROVERS)return hold('approval-missing')
  if(!local(env.AI_SE_APPROVERS))return deny('local-files')
  const verified=checkRequest(dir,bytes,parseJson(proof),pem,env.AI_SE_APPROVERS)
  if(verified.decision!=='verified')return result(verified.decision,'approval')
  if(verified.policyHash!==data.policyHash||verified.operation!=='send')return deny('policy-changed')
  return {...result('verified','matched'),body:data.body,at:verified.at,expires:verified.expires,
    binding:digest(json([verified.fingerprint,digest(proof),digest(pem)]))}
}
function run(args,receiver){
  try{
    const first=inspect(...args)
    if(first.decision!=='verified')return first
    const final=inspect(...args)
    if(final.decision!=='verified')return final
    if(first.binding!==final.binding||!first.body.equals(final.body))return deny('input-changed')
    const now=Date.now()
    if(!(Date.parse(final.at)<=now&&now<Date.parse(final.expires)))return deny('approval')
    if(receiver)receiver.push(Buffer.from(final.body))
    return result('verified','matched')
  }catch{return deny('input')}
}
export function checkTransfer(dir,intent,request,receipt,key,env=process.env){
  return run([dir,intent,request,receipt,key,env])
}
export function simulateTransfer(dir,intent,request,receipt,key,env){
  const receiver=[]
  const report=run([dir,intent,request,receipt,key,env],receiver)
  return {...report,received:receiver.length,receivedHash:receiver.length?digest(receiver[0]):null}
}

// A07 local exercise. Only the three fixed names below are ever read as sources.
// A proposal is data, never a path to open, a command or an instruction to apply.
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {controlBytes,digest,parseJson,resolvePolicy} from './policy.mjs'
import {checkRequest} from './approval.mjs'

export const original=Object.freeze({
  'screen.txt':'会員番号 00001234\n月額 1005\n',
  'nightly.csv':'A,00001234,K0001,1005\n',
  'partner.txt':'000012340000001005'
})
export const plan=Object.freeze({
  project:'synthetic',story:'LAB-US-02',revision:2,integrator:'architect',
  owners:Object.freeze({'screen.txt':'frontend','nightly.csv':'backend'})
})
const hash=value=>digest(JSON.stringify(value))
export const revision=hash([plan,original])

export function execution(layers,independentTasks){
  const {parallel,conflicts}=resolvePolicy(layers)
  if(conflicts.length)throw Error('POLICY_CONFLICT')
  if(!Number.isSafeInteger(independentTasks)||independentTasks<1)throw Error('NO_TASK')
  return parallel==='off'||independentTasks===1?'single':'parallel'
}

export function sources(root){
  return Object.fromEntries(Object.keys(original).map(path=>{
    const bytes=controlBytes(join(root,path),4096)
    if(!bytes)throw Error('MISSING_SOURCE')
    return [path,new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)]
  }))
}

// Faults are deliberate submissions to private slots. They confer no ownership.
export function prepare(root,worker,fault=''){
  const files=sources(root)
  const owner=fault==='owner'?'frontend':worker
  const path=worker==='frontend'||fault==='collision'?'screen.txt':'nightly.csv'
  const base=hash([fault==='stale'?{...plan,revision:1}:plan,files])
  const content=files[path].replace('00001234',fault==='collision'?'000012340000':'000000001234')
  return JSON.stringify({owner,path,base,content})
}

export const slots=Object.freeze(['frontend.json','backend.json','retry.json'])
export function inspect(root,pins,retry=false){
  const blocked=new Set()
  const files=new Map()
  const offers=[]
  const names=[slots[0],slots[retry?2:1]]
  const targets=new Set()
  for(const [index,name] of names.entries()){
    // Bind each slot to its assigned worker as well as checking path ownership.
    const worker=['frontend','backend'][index]
    try{
      const bytes=controlBytes(join(root,name),4096)
      if(!bytes){blocked.add('MISSING_PROPOSAL');continue}
      const sha256=digest(bytes)
      offers.push({name,sha256})
      if(sha256!==pins[index])blocked.add('PROPOSAL_CHANGED')
      const data=parseJson(bytes)
      const {owner,path,base,content}=data
      if(!isDeepStrictEqual(data,{owner,path,base,content})||
         ![owner,path,base,content].every(t=>typeof t==='string'))throw Error('INVALID')
      const key=path.normalize('NFC').toLowerCase()
      if(targets.has(key))blocked.add('CONFLICT')
      targets.add(key)
      if(owner!==worker||!Object.hasOwn(plan.owners,path)||plan.owners[path]!==owner)
        blocked.add('OWNERSHIP')
      if(base!==revision)blocked.add('STALE_BASE')
      if(!files.has(path))files.set(path,content)
    }catch{blocked.add('INVALID_PROPOSAL')}
  }
  // Independent expected values for this exercise, including the fixed-width exclusion.
  if(!blocked.size && (files.get('screen.txt')!=='会員番号 000000001234\n月額 1005\n'||
     files.get('nightly.csv')!=='A,000000001234,K0001,1005\n'))blocked.add('BUSINESS_MISMATCH')
  let current=null
  try{
    current=sources(root)
    if(!isDeepStrictEqual(current,original))blocked.add('SOURCE_CHANGED')
  }catch{blocked.add('INVALID_SOURCE')}

  const candidate=blocked.size?null:{...current,...Object.fromEntries(files)}
  const request=candidate&&{project:plan.project,operation:'merge',target:plan.story,
    revision:hash([revision,offers,candidate]),scope:'A07 synthetic'}
  const approval=request&&checkRequest(root,Buffer.from(JSON.stringify(request)))
  return {offers,current,blocked:[...blocked],candidate,request,approval,applied:false}
}

import {writeReport} from './report-file.mjs'
// A diagnostic only. Never return policy values or automatically replace a baseline.
import {realpathSync,statSync} from 'node:fs'
import {isDeepStrictEqual as equal} from 'node:util'
import {controlBytes,digest,parseJson,readPolicy,policyHash,levels,fields} from './policy.mjs'

const format='ai-se/policy-snapshot/v1'
const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
const keys=(x,expected)=>object(x)&&equal(Object.keys(x).sort(),[...expected].sort())
function assert(ok){if(!ok)throw Error('snapshot')}
function inspect(dir){
  const root=realpathSync(dir)
  assert(statSync(root).isDirectory())
  const {originals,policy}=readPolicy(root)
  const effective=Object.fromEntries(fields.map(k=>[k,digest(JSON.stringify([k,policy[k]]))]))
  return {format,workspace:digest(root),policyHash:policyHash(policy),originals,
    layers:policy.sources,effective,conflicts:policy.conflicts}
}
function validate(value,current){
  assert(keys(value,Object.keys(current))&&value.format===format&&value.workspace===current.workspace)
  assert(pin(value.policyHash)&&keys(value.layers,levels)&&keys(value.originals,levels))
  assert(keys(value.effective,fields)&&Object.values(value.effective).every(pin))
  for(const name of levels){
    const layer=value.layers[name]
    if(layer===null)assert(value.originals[name]===null)
    else assert(pin(value.originals[name])&&object(layer)&&Object.entries(layer).every(([k,h])=>fields.includes(k)&&pin(h)))
  }
  const candidates=levels.flatMap(k=>fields.map(f=>k+'.'+f))
  assert(Array.isArray(value.conflicts)&&equal(value.conflicts,candidates.filter(k=>value.conflicts.includes(k))))
}
const flags={approvalTransferred:false,executionAllowed:false,humanAcceptance:'pending'}
export function policyDifference(command,args){
  try{
    const save=command==='policy-snapshot'
    const [dir,file,sha256]=args
    assert(args.length===(save?2:3)&&/\.json$/i.test(file))
    assert([dir,file].every(s=>s&&!s.startsWith('--')&&!/^[\\/]{2}/.test(s)))
    const current=inspect(dir)
    if(save){
      const data=JSON.stringify(current,null,2)+'\n'
      assert(equal(current,inspect(dir)))
      writeReport(file,data)
      return {...flags,sha256:digest(data),policyHash:current.policyHash,conflicts:current.conflicts}
    }
    const bytes=controlBytes(file,65536)
    assert(pin(sha256)&&bytes&&digest(bytes)===sha256)
    const before=parseJson(bytes)
    validate(before,current)
    const changedLayers=levels.filter(k=>!equal(before.layers[k],current.layers[k]))
    const changedFields=changedLayers.flatMap(k=>fields
      .filter(f=>before.layers[k]?.[f]!==current.layers[k]?.[f]).map(f=>k+'.'+f))
    const edited=levels.filter(k=>before.originals[k]!==current.originals[k])
    const effectiveChanges=fields.filter(k=>before.effective[k]!==current.effective[k])
    const conflicts=current.conflicts
    const added=conflicts.filter(k=>!before.conflicts.includes(k))
    const cleared=before.conflicts.filter(k=>!conflicts.includes(k))
    const changed=before.policyHash!==current.policyHash
    assert(changed===!!(changedLayers.length||effectiveChanges.length||added.length||cleared.length))
    assert(changedLayers.every(k=>edited.includes(k)))
    assert(equal(current,inspect(dir))&&bytes.equals(controlBytes(file,65536)))
    const status=changed||conflicts.length?'hold':edited.length?'equivalent':'same'
    return {...flags,status,baseline:before.policyHash,policyHash:current.policyHash,
      edited,changedLayers,changedFields,effectiveChanges,conflicts,added,cleared}
  }catch{
    throw Error('規約の原本、案件の場所、照合票の指紋、保存先を確認してください')
  }
}

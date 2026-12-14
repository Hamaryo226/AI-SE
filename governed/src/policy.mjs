import { createHash, verify } from 'node:crypto'
import {closeSync,constants,fstatSync,lstatSync,openSync,readFileSync,readSync} from 'node:fs'
import { join } from 'node:path'

export const digest = data => createHash('sha256').update(data).digest('hex')
// Validate syntax first. Walk only object delimiters and quoted tokens in valid JSON.
// Compare decoded keys so different escape spellings cannot override the same field.
export function parseJson(bytes){
  const text=typeof bytes==='string'?bytes:new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  const value=JSON.parse(text)
  const parents=[]
  for(const [token,key] of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}]/g)){
    if(token==='{')parents.push(new Set())
    else if(token==='}')parents.pop()
    else if(key){
      const field=JSON.parse(token.slice(0,-key.length))
      const seen=parents.at(-1)
      if(seen.has(field))throw new SyntaxError('JSONの同一オブジェクト内に重複項目があります')
      seen.add(field)
    }
  }
  return value
}
export const read = file => parseJson(readFileSync(file))

// Policy, authority and artifact metadata are bounded local snapshots. Missing
// files are distinct from existing, unreadable or aliased inputs.
export function controlBytes(path,limit=32*1024*1024) {
  const stat=()=>lstatSync(path,{bigint:true,throwIfNoEntry:false})
  const before=stat()
  if(!before)return
  const same=info=>info&&['dev','ino','size','mtimeNs','ctimeNs','nlink'].every(k=>info[k]===before[k])
  const invalid=()=>{throw Error('検査対象のファイルまたは版を確認してください')}
  if(!before.isFile()||before.nlink!==1n||before.size>limit)invalid()
  const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))
  try{
    const current=()=>fstatSync(fd,{bigint:true})
    if(!same(current()))invalid()
    const bytes=Buffer.alloc(Number(before.size))
    for(let n=0;n<bytes.length;){
      const count=readSync(fd,bytes,n,bytes.length-n)
      if(!count)invalid()
      n+=count
    }
    if(!same(current())||!same(stat()))invalid()
    return bytes
  }finally{closeSync(fd)}
}
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const valid = x => typeof x === 'string' && x.trim().length > 0
export const levels = Object.freeze(['organization','customer','project','sprint'])
export const fields = Object.freeze(['commands','destinations','classes','packages','denyTools','parallel'])
const ordered = list => [...new Set(list)].sort()
export const policyHash = policy => digest(JSON.stringify(policy))
const initial = {
  // Empty destination or package sets are valid, never wildcard.
  commands:['pwd','git status','git status --short','git diff --stat','git diff --check','git ls-files','node --version'],
  destinations:[], classes:['synthetic'], packages:[], denyTools:[], parallel:'needed'
}
export function resolvePolicy(layers={}) {
  if (!record(layers) || Object.keys(layers).some(k=>!levels.includes(k))) throw Error('不明な設定階層')
  const out = structuredClone(initial)
  // Commit to each layer even when a narrower layer hides its effect.
  const sources = {}
  const set = new Set()
  const conflicts = []
  for (const name of levels) {
    if (!Object.hasOwn(layers,name)) { sources[name]=null; continue }
    const layer = layers[name]
    if (!record(layer)) throw Error('設定形式不正 '+name)
    if(Object.keys(layer).some(k=>!fields.includes(k)))throw Error('不明な設定項目 '+name)
    sources[name]={}
    for (const field of fields) {
      if(!Object.hasOwn(layer,field))continue
      const value=layer[field]
      if (field === 'parallel') {
        const modes = ['off','needed','active']
        if (!modes.includes(value)) throw Error('並列実行設定不正')
        if (set.has(field) && modes.indexOf(value)>modes.indexOf(out[field])) conflicts.push(name+'.'+field)
        else out[field] = value
      } else {
        if (!Array.isArray(value) || !value.every(v=>valid(v)&&v.isWellFormed())) throw Error('一覧形式不正 '+field)
        if (field==='denyTools') out[field]=[...new Set([...out[field],...value.map(v=>v.toLowerCase())])]
        else if (!set.has(field) && name==='organization') out[field]=[...new Set(value)]
        else {
          if (value.some(v=>!out[field].includes(v))) conflicts.push(name+'.'+field)
          out[field]=out[field].filter(v=>value.includes(v))
        }
      }
      const normalized=field==='parallel'?value:ordered(field==='denyTools'?value.map(v=>v.toLowerCase()):value)
      sources[name][field]=digest(JSON.stringify([field,normalized]))
      set.add(field)
    }
  }
  for(const field of fields)if(field!=='parallel')out[field]=ordered(out[field])
  return {...out, conflicts, format:'ai-se/policy/v2', sources}
}
export function readPolicy(root) {
  const layers = {},originals={}
  const config=join(root,'.ai-se')
  const policies=join(config,'policies')
  for(const path of [config,policies]){
    const stat=lstatSync(path,{throwIfNoEntry:false})
    if(stat&&!stat.isDirectory())throw Error('規約の配置を確認してください')
  }
  for (const name of levels) {
    const bytes=controlBytes(join(policies,name+'.json'))
    originals[name]=bytes===undefined?null:digest(bytes)
    if(bytes!==undefined)layers[name]=parseJson(bytes)
  }
  return {policy:resolvePolicy(layers),originals}
}
export const loadPolicy=root=>readPolicy(root).policy

function timestamp(s) {
  const m=/^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(s)
  if(!m || new Date(m[1]).toISOString().slice(0,10)!==m[1])return NaN
  return Date.parse(s)
}
// Verify the request bytes. The separate approval module checks the signer’s authority.
export function assess(policy, bytes, receipt, publicKey, now = Date.now()) {
  const req=parseJson(bytes)
  const fingerprint=digest(bytes)
  const result=(decision,reason)=>({decision,reason,fingerprint})
  const deny=reason=>result('deny',reason)
  if (!record(req) || ![req.project,req.operation,req.target,req.revision,req.scope].every(valid)) return deny('対象不明')
  const keys=['project','operation','target','revision','scope']
  if (req.operation==='install') {
    keys.push('dependencies')
    if (!Array.isArray(req.dependencies)||!req.dependencies.length) return deny('依存関係未確認')
    if (!req.dependencies.every(dep=>valid(dep)&&policy.packages.includes(dep)) ||
        !req.dependencies.includes(req.target)) return deny('許可外の依存関係')
  } else if (['send','push'].includes(req.operation)) {
    keys.push('classification')
    // Do not let the URL parser silently repair an ambiguous transport target.
    if(!/^https:\/\/[^/?#]/i.test(req.target)||/[\s\\\x00-\x1f\x7f]/.test(req.target))return deny('送信先不正')
    let url
    try { url = new URL(req.target) } catch { return deny('送信先不正') }
    if (url.protocol!=='https:'||url.password||url.username||!policy.destinations.includes(url.origin)||
      !policy.classes.includes(req.classification)) return deny('送信条件不一致')
  } else if (!['merge','schema','production','delivery','publish','design'].includes(req.operation)) {
    return deny('操作不明')
  }
  if (Object.keys(req).some(k=>!keys.includes(k))) return deny('定義外の申請項目')
  if (!receipt || !publicKey) return result('hold','人間の署名が必要')
  try {
    const {approver,at,expires,signature}=receipt
    if (![approver,at,expires,signature].every(valid)||!(timestamp(at)<=now && now<timestamp(expires))) return deny('承認期間外')
    if(Object.keys(receipt).length!==4 || !/^[A-Za-z0-9+/]{86}==$/.test(signature)||
        Buffer.from(signature,'base64').toString('base64')!==signature)return deny('署名形式不正')
    const message=Buffer.from(JSON.stringify(['ai-se/v2',fingerprint,policyHash(policy),approver,at,expires]))
    if (verify(null,message,publicKey,Buffer.from(signature,'base64'))) return result('verified','対象と署名の一致')
  } catch { /* do not disclose key material */ }
  return deny('署名不一致')
}

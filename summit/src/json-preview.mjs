// Optional offline check. Never invoke a tool or return a host permission.
import {lstatSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {controlBytes,digest,parseJson} from './policy.mjs'
import {respond} from './hook.mjs'

const eventLimit=4*1024*1024
const fileLimit=512*1024
function ensure(ok){if(!ok)throw Error()}
function exact(value,keys){
  ensure(value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)))
}

function decode(product,event){
  if(product==='copilot'){
    exact(event,['toolName','toolArgs'])
    ensure(event.toolName==='replace_string_in_file'&&typeof event.toolArgs==='string')
    const args=parseJson(event.toolArgs)
    exact(args,['filePath','oldString','newString'])
    return [args.filePath,args.oldString,args.newString]
  }
  exact(event,['tool_name','tool_input'])
  const args=event.tool_input
  if(product==='claude'){
    ensure(event.tool_name==='Write')
    exact(args,['file_path','content'])
    return [args.file_path,undefined,args.content]
  }
  ensure(product==='codex'&&event.tool_name==='apply_patch')
  exact(args,['input'])
  ensure(typeof args.input==='string'&&!args.input.includes('\r'))
  const lines=args.input.split('\n',7)
  const prefix='*** Update File: '
  ensure(lines.length===6&&lines[0]==='*** Begin Patch'&&lines[1].startsWith(prefix)&&
    lines[2]==='@@'&&lines[3].startsWith('-')&&lines[4].startsWith('+')&&lines[5]==='*** End Patch')
  return [lines[1].slice(prefix.length),lines[3].slice(1),lines[4].slice(1)]
}

function readEvent(args){
  try{
    ensure(Array.isArray(args)&&args.length===4&&args.every(v=>typeof v==='string'&&
      v.trim()&&!/^(?:--|[\\/]{2})|[\x00-\x1f]/.test(v)))
    const [product,dir,beforeHash,file]=args
    ensure(['codex','claude','copilot'].includes(product)&&/^[0-9a-f]{64}$/.test(beforeHash))
    ensure(lstatSync(dir).isDirectory())
    const root=realpathSync(dir)
    const bytes=controlBytes(file,eventLimit)
    return {product,root,beforeHash,file,bytes,event:parseJson(bytes)}
  }catch{
    throw Error('製品・作業場所・原本の指紋・変更要求ファイルを確認してください。')
  }
}

export function jsonPreview(args){
  const {product,root,beforeHash,file,bytes,event}=readEvent(args)
  try{
    const [name,old,value]=decode(product,event)
    ensure(typeof name==='string'&&/^[a-z0-9_-]{1,100}\.json$/i.test(name))
    ensure(typeof value==='string'&&value.isWellFormed()&&Buffer.byteLength(value)<=fileLimit)
    ensure(Object.keys(respond(product,root,event,'pre')).length===0)
    const path=join(root,name)
    const source=controlBytes(path,fileLimit)
    ensure(source&&digest(source)===beforeHash)
    if(product!=='claude'){
      ensure(typeof old==='string'&&old.length&&old.isWellFormed()&&source.equals(Buffer.from(old)))
    }
    const candidate=Buffer.from(value)
    parseJson(candidate)
    ensure(bytes.equals(controlBytes(file,eventLimit))&&source.equals(controlBytes(path,fileLimit)))
    return {status:'review',pre:'neutral',beforeHash,eventHash:digest(bytes),candidateHash:digest(candidate),
      humanAcceptance:'pending',executionAllowed:false}
  }catch{
    process.exitCode=2
    return {status:'hold',pre:'deny',candidateHash:null,humanAcceptance:'pending',executionAllowed:false}
  }
}

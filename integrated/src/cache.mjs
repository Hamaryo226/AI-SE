import {createHash} from 'node:crypto'
import {closeSync,constants,fstatSync,lstatSync,openSync,readdirSync,readSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {inspectDependencies} from './dependencies.mjs'
import {digest,parseJson} from './policy.mjs'

const maxBytes=32*1024*1024
const same=(a,b)=>b&&['dev','ino','size','mtimeNs','ctimeNs','nlink'].every(k=>a[k]===b[k])
const stat=path=>lstatSync(path,{bigint:true,throwIfNoEntry:false})

// Read the inspected file descriptor only. Never follow cache links or load code.
function readRegular(path,consume) {
  const initial=stat(path)
  if(!initial)return 'cache-missing'
  if(initial.isSymbolicLink()||initial.isFile()&&initial.nlink!==1n)return 'cache-link'
  if(!initial.isFile()||initial.size>maxBytes)return 'cache-invalid'
  const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))
  try{
    if(!same(initial,fstatSync(fd,{bigint:true})))return 'cache-changed'
    const block=Buffer.allocUnsafe(64*1024)
    let total=0
    while(true){
      const length=readSync(fd,block)
      if(!length)break
      total+=length
      if(total>maxBytes)return 'cache-invalid'
      consume(block.subarray(0,length))
    }
    if(BigInt(total)!==initial.size||!same(initial,fstatSync(fd,{bigint:true}))||
       !same(initial,stat(path)))return 'cache-changed'
  }finally{closeSync(fd)}
}

// Reuse only the exact catalog bytes accepted by the dependency inspection.
function integrityMap(file,expectedHash) {
  const chunks=[]
  if(readRegular(file,part=>chunks.push(Buffer.from(part))))throw Error()
  const bytes=Buffer.concat(chunks)
  if(digest(bytes)!==expectedHash)throw Error()
  return new Map(parseJson(bytes).packages.map(item=>[item.id,item.integrity]))
}

export function verifyCache(dir,catalogFile,cacheDir,resolvedFile) {
  const report=inspectDependencies(dir,catalogFile,resolvedFile)
  const {ecosystem,revision,findings,request}=report
  const expected=request?.dependencies.length??0
  let verified=0
  function result(){
    const matched=report.matched&&verified===expected&&findings.length===0
    return {ecosystem,revision,expected,verified,findings,matched,installationApproved:false,
      requestFingerprint:matched?digest(JSON.stringify(request)):null}
  }
  if(!report.matched)return result()
  const issue=(code,index=0)=>findings.push({code,index})
  try{
    if(typeof cacheDir!=='string'||!cacheDir||/^[\\/]{2}/.test(cacheDir))throw Error()
    const root=resolve(cacheDir)
    const initial=stat(root)
    if(!initial?.isDirectory()){
      issue(!initial?'cache-missing':initial.isSymbolicLink()?'cache-link':'cache-invalid')
      return result()
    }
    const catalog=integrityMap(catalogFile,report.inputs.catalog)
    const entries=new Set(readdirSync(root))
    const checked=new Set()
    for(const {id,index} of report.packages){
      if(checked.has(id))continue
      checked.add(id)
      // Neither a package ID nor a URL from input is used as a path component.
      const name=digest(id)+'.txt'
      if(!entries.delete(name)){issue('cache-missing',index);continue}
      const hash=createHash('sha512')
      const error=readRegular(join(root,name),chunk=>hash.update(chunk))
      if(error)issue(error,index)
      else if('sha512-'+hash.digest('base64')!==catalog.get(id))issue('cache-integrity-mismatch',index)
      else verified++
    }
    if(entries.size)issue('cache-extra')
    if(!same(initial,stat(root)))issue('cache-changed')
  }catch{issue('cache-invalid')}
  return result()
}

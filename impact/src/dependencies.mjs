import {lstatSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual as equal} from 'node:util'
import {controlBytes,parseJson,digest, loadPolicy,policyHash as hashPolicy} from './policy.mjs'

const object=x=>x!==null && typeof x==='object' && !Array.isArray(x)
const matches=(value,pattern)=>typeof value==='string' && value.length<=256 && pattern.test(value)
const npmName=name=>matches(name,/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/)
const mavenName=name=>matches(name,/^[A-Za-z0-9][A-Za-z0-9._-]*:[A-Za-z0-9][A-Za-z0-9._-]*$/)
const fixed=version=>matches(version,/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/)
function validId(id,maven) {
  if(typeof id!=='string')return false
  const i=id.lastIndexOf('@')
  return i>0 && (maven?mavenName:npmName)(id.slice(0,i)) && fixed(id.slice(i+1))
}
function exactFields(value,keys) {
  return object(value)&&equal(Object.keys(value).sort(),keys.slice().sort())
}
function validList(ids,maven) {
  return Array.isArray(ids)&&ids.every(id=>validId(id,maven))&&new Set(ids).size===ids.length
}
function validSource(url) {
  if(typeof url!=='string'||!/^https:\/\/[a-z0-9.-]+(?::\d+)?\/[a-zA-Z0-9._@+/-]+$/.test(url))return false
  return URL.canParse(url)&&new URL(url).href===url
}
function validIntegrity(text) {
  if(!matches(text,/^sha512-[a-zA-Z0-9+/]{86}==$/))return false
  return Buffer.from(text.slice(7),'base64').toString('base64')===text.slice(7)
}
const artifactKeys=['id','resolved','integrity','license','requires']
function readCatalog(data) {
  if(!exactFields(data,['format','project','packages']) || data.format!=='ai-se/dependency-catalog/v1' ||
     !matches(data.project,/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/) || !Array.isArray(data.packages))return
  const entries=new Map()
  for(const item of data.packages){
    if(!exactFields(item,artifactKeys))return
    const maven=validId(item.id,true)
    if(!(maven||validId(item.id,false))||entries.has(item.id)||!validList(item.requires,maven)||
       !validSource(item.resolved)||!validIntegrity(item.integrity)||
       !matches(item.license,/^[A-Za-z0-9][A-Za-z0-9.-]*$/))return
    entries.set(item.id,item)
  }
  return entries
}

// A deliberately small subset. Direct declarations must be exact, even with a lock.
function satisfies(version,spec,direct) {
  if(!fixed(version)||typeof spec!=='string')return false
  if(direct||!['~','^'].includes(spec[0]))return spec===version
  if(!fixed(spec.slice(1)))return false
  const min=spec.slice(1).split('.').map(Number)
  const actual=version.split('.').map(Number)
  const first=min.findIndex((n,i)=>n!==actual[i])
  const stable=spec[0]==='~'?2:min[0]?1:min[1]?2:3
  return first===-1 || first>=stable && actual[first]>min[first]
}
const sections=['dependencies','devDependencies','optionalDependencies','peerDependencies']
const lifecycle=['preinstall','install','postinstall','prepublish','preprepare','prepare','postprepare',
  'predependencies','dependencies','postdependencies']
function scripts(row) {
  return row.hasInstallScript===true || row.hasInstallScript!==undefined && row.hasInstallScript!==false ||
    row.scripts!==undefined && (!object(row.scripts)||lifecycle.some(k=>Object.hasOwn(row.scripts,k)))
}
function unsupported(row) {
  return ['workspaces','overrides','bundleDependencies','bundledDependencies','link','inBundle','hasShrinkwrap']
    .some(k=>Object.hasOwn(row,k))
}

// Look up the nearest installed copy, including nested scopes and hoisted entries.
// The keys are data, never filenames to open on the host.
function locate(rows,parent,name,peer) {
  let base=parent
  if(base&&peer)base=base.slice(0,base.lastIndexOf('node_modules/'))
  while(true){
    const path=base+'node_modules/'+name
    if(rows.has(path))return path
    if(!base)return
    base=base.slice(0,base.lastIndexOf('node_modules/'))
  }
}
function npmGraph(manifest,lock,issue) {
  const rows=new Map()
  if(!object(manifest)){issue('manifest-invalid');return rows}
  if(scripts(manifest))issue('root-install-script')
  if(unsupported(manifest))issue('unsupported-manifest')
  if(!object(lock)||lock.lockfileVersion!==3||!object(lock.packages)||!object(lock.packages[''])){
    issue('lock-v3-required')
    return rows
  }
  const root=lock.packages['']
  if(unsupported(root)||scripts(root)||Object.hasOwn(root,'requires')||Object.hasOwn(lock,'dependencies')||
    Object.hasOwn(lock,'requires')&&typeof lock.requires!=='boolean')issue('unsupported-lock-root')
  for(const key of [...sections,'name','version']){
    if(!equal(manifest[key],root[key]))issue('root-mismatch')
  }
  for(const key of ['name','version']){
    if(lock[key]!==undefined&&lock[key]!==manifest[key])issue('root-mismatch')
  }
  let index=0
  for(const [path,item] of Object.entries(lock.packages)){
    if(path==='')continue
    index++
    const parts=path.split(/(?:^|\/)node_modules\//)
    const name=parts.at(-1)
    if(!object(item)||parts.shift()!==''||!parts.length||!parts.every(npmName)){
      issue('lock-entry-invalid',index)
      continue
    }
    if(unsupported(item)||Object.hasOwn(item,'requires')||item.name!==undefined&&item.name!==name)issue('unsupported-entry',index)
    if(!fixed(item.version))issue('version-not-pinned',index)
    const id=fixed(item.version)?name+'@'+item.version:null
    rows.set(path,{index,id,item,edges:[],direct:false,installScript:scripts(item)})
  }
  function connect(path,row,source) {
    for(const section of sections){
      if(!Object.hasOwn(source,section))continue
      if(!object(source[section])){issue('declaration-invalid',row?.index);continue}
      if(row&&section==='devDependencies'){issue('unsupported-entry',row.index);continue}
      for(const [name,spec] of Object.entries(source[section])){
        if(!npmName(name)){issue('declaration-invalid',row?.index);continue}
        if(!row&&!fixed(spec))issue('direct-not-pinned')
        const key=locate(rows,path?path+'/':'',name,section==='peerDependencies')
        const child=rows.get(key)
        if(!child){issue('dependency-missing',row?.index);continue}
        if(!satisfies(child.item.version,spec,!row))issue('version-mismatch',child.index)
        if(row)row.edges.push(key)
        else child.direct=true
      }
    }
  }
  connect('',null,manifest)
  for(const [path,row] of rows){
    const parent=path.lastIndexOf('/node_modules/')
    if(parent>=0&&!rows.has(path.slice(0,parent)))issue('parent-missing',row.index)
    connect(path,row,row.item)
  }
  return rows
}

function mavenGraph(data,issue) {
  const rows=new Map()
  if(!exactFields(data,['format','direct','packages'])||data.format!=='ai-se/maven-resolved/v1'||
    !validList(data.direct,true)||!Array.isArray(data.packages)){
    issue('resolved-list-invalid')
    return rows
  }
  for(const [i,item] of data.packages.entries()){
    if(!exactFields(item,artifactKeys)||!validId(item.id,true)||rows.has(item.id)||!validList(item.requires,true)){
      issue('resolved-entry-invalid',i+1)
      continue
    }
    rows.set(item.id,{index:i+1,id:item.id,item,edges:item.requires,direct:false,installScript:null})
  }
  for(const id of data.direct){
    if(rows.has(id))rows.get(id).direct=true
    else issue('dependency-missing')
  }
  return rows
}

function compare(rows,catalog,allowed,issue) {
  const reachable=new Set([...rows.values()].filter(r=>r.direct))
  if(!reachable.size)issue('no-direct-dependencies')
  for(const row of reachable){
    for(const key of row.edges)if(rows.has(key))reachable.add(rows.get(key))
  }
  return [...rows.values()].map(row=>{
    const {index,id,direct,item,installScript}=row
    const expected=catalog.get(id)
    const check=(ok,code)=>{if(!ok)issue(code,index)}
    check(reachable.has(row),'unreachable')
    check(allowed.has(id),'policy-denied')
    check(expected,'not-in-catalog')
    check(!installScript,'install-script')
    check(validSource(item.resolved)&&item.resolved===expected?.resolved,'source-mismatch')
    check(validIntegrity(item.integrity)&&item.integrity===expected?.integrity,'integrity-mismatch')
    check(item.license&&item.license===expected?.license,'license-mismatch')
    const children=new Set(row.edges.map(key=>rows.get(key)?.id))
    check(!children.has(undefined),'dependency-missing')
    check(expected&&equal([...children].sort(),expected.requires.slice().sort()),'requires-mismatch')
    // Only echo catalog IDs. Never include untrusted names, URLs, commands or paths.
    return {index,id:expected?.id??null,direct,installScript}
  })
}

export function inspectDependencies(dir,catalogFile,resolvedFile) {
  const ecosystem=resolvedFile===undefined?'npm':'maven'
  const scope=ecosystem+' 直接・推移依存一式のオフライン導入のみ（通信・スクリプト・ビルドを除く）'
  const findings=[]
  const issue=(code,index=0)=>findings.push({code,index})
  const inputs={}
  let packages=[]
  let project
  function input(key,path) {
    const bytes=controlBytes(path)
    if(bytes===undefined){issue(key+'-missing');return}
    inputs[key]=digest(bytes)
    return parseJson(bytes)
  }
  try {
    if([dir,catalogFile,resolvedFile].some(path=>/^[\\/]{2}/.test(path)))throw Error()
    if(!lstatSync(dir).isDirectory())throw Error()
    const policy=loadPolicy(dir)
    inputs.policy=hashPolicy(policy)
    if(policy.conflicts.some(k=>k.endsWith('.packages')))issue('policy-conflict')
    const data=input('catalog',catalogFile)
    const catalog=readCatalog(data)
    if(!catalog)issue('catalog-invalid')
    else project=data.project
    if(ecosystem==='npm'){
      for(const file of ['npm-shrinkwrap.json','binding.gyp']){
        if(lstatSync(join(dir,file),{throwIfNoEntry:false}))issue('unsupported-project-file')
      }
    }
    const rows=ecosystem==='npm'
      ? npmGraph(input('manifest',join(dir,'package.json')),input('lock',join(dir,'package-lock.json')),issue)
      : mavenGraph(input('resolved',resolvedFile),issue)
    packages=compare(rows,catalog??new Map(),new Set(policy.packages),issue)
  }catch{issue('input-invalid')}
  const revision=digest(JSON.stringify(['ai-se/dependencies/v1',scope,inputs]))
  const matched=findings.length===0
  const dependencies=[...new Set(packages.map(p=>p.id))].sort()
  const request=matched?{project,operation:'install',target:packages.find(p=>p.direct).id,
    revision,scope,dependencies}:null
  return {ecosystem,matched,installationApproved:false,inputs,revision,scope,packages,findings,request}
}

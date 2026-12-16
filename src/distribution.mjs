import {guide,standaloneGuide} from './guidance.mjs'
import {platforms,suffix,installStandalone} from './standalone.mjs'
import fs from 'node:fs'
import { join, dirname, resolve, relative, isAbsolute, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { randomUUID } from 'node:crypto'
import {parseJson, digest, loadPolicy } from './policy.mjs'

export const base=resolve(import.meta.dirname,'..')
export const release='0.15.0'
export const products=Object.keys(platforms)
const meta='.ai-se/state/'
const manifest=meta+'release.json'
const previous=meta+'previous.json'
const marker=meta+'.gitignore'
const legacyRuntime=['.ai-se/runtime/hook.mjs','.ai-se/runtime/policy.mjs']
const runtime=[...legacyRuntime,'.ai-se/runtime/harness.mjs','.ai-se/runtime/base-hook.mjs']
const runtimeSource=path=>path.endsWith('/base-hook.mjs')?'src/hook.mjs':
  path.endsWith('/hook.mjs')?'src/guard.mjs':path.replace('.ai-se/runtime/','src/')
const json=value=>JSON.stringify(value,null,2)+'\n'
const hash=text=>text===null?null:digest(text)
const obj=x=>x && typeof x==='object' && !Array.isArray(x) && !JSON.isRawJSON(x)
function validate(targets) {
  if (!Array.isArray(targets)||!targets.length||new Set(targets).size!==targets.length||
      targets.some(t=>!products.includes(t))) throw Error('製品名は '+products.join(','))
}
const ownsSkills=(t,targets)=>t!=='copilot'||targets.length===1
function allowed(k,targets) {
  return runtime.includes(k)||targets.some(t=>{
    const [skills,agents,hooks]=platforms[t]
    if(k===hooks)return true
    if(k.startsWith(agents+'/')&&k.endsWith(suffix(t)))
      return /^ai-se-[a-z0-9-]+$/.test(k.slice(agents.length+1,-suffix(t).length))
    return ownsSkills(t,targets)&&k.startsWith(skills+'/')&&
      /^ai-se-[a-z0-9-]+\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(k.slice(skills.length+1))
  })
}
// Reject path traversal, links, Windows aliases and writes through non-regular files.
function pathAt(root,key) {
  let path=root
  for (const part of key.split('/')) {
    if (!part || /[\\:\x00-\x1f]|[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part)) throw Error('不正なパス')
    path=join(path,part)
    const stat=fs.lstatSync(path,{throwIfNoEntry:false})
    if (stat?.isSymbolicLink()) throw Error('シンボリックリンク '+key)
    if(stat && !stat.isDirectory() && !stat.isFile())throw Error('特殊ファイル '+key)
  }
  return path
}
function get(root,key) {
  const path=pathAt(root,key)
  if(!fs.existsSync(path))return null
  if(fs.statSync(path).nlink!==1)throw Error('リンクまたはディレクトリ '+key)
  const bytes=fs.readFileSync(path)
  const text=bytes.toString()
  if(!bytes.equals(Buffer.from(text))) throw Error('UTF-8以外のファイル '+key)
  return text
}
function put(root,key,value,restoreMode) {
  const path=pathAt(root,key)
  if(value===null) { if(fs.existsSync(path))fs.unlinkSync(path); return }
  fs.mkdirSync(dirname(path),{recursive:true,mode:0o700})
  const tmp=path+'.tmp-'+randomUUID()
  const mode=restoreMode??fs.statSync(path,{throwIfNoEntry:false})?.mode
  try {
    fs.writeFileSync(tmp,value,{flag:'wx',mode:0o600})
    if(mode!==undefined)fs.chmodSync(tmp,mode&0o777)
    const writtenMode=fs.statSync(tmp).mode
    fs.renameSync(tmp,path)
    return writtenMode
  } finally { if(fs.existsSync(tmp))fs.unlinkSync(tmp) }
}
function agent(t,id,body) {
  const description=body.split(/\r?\n/).find(line=>line.trim()&&!line.startsWith('#'))
  if(!description)throw Error('役割説明なし '+id)
  const q=JSON.stringify
  if(t==='codex')return 'name = '+q(id.replaceAll('-','_'))+'\ndescription = '+q(description)+'\ndeveloper_instructions = '+q(body)+'\n'
  return '---\nname: '+id+'\ndescription: '+q(description)+'\n---\n\n'+body
}
function addHooks(t,original,legacyNumbers=false) {
  // Legacy releases used the native number conversion. Only replay that for their ledger.
  const parsed=original===null?{}:parseJson(original)
  const config=original===null||legacyNumbers?parsed:JSON.parse(original,(_key,value,context)=>
    typeof value==='number'&&String(value)!==context.source?JSON.rawJSON(context.source):value)
  if(!obj(config))throw Error('既存設定の形式を確認してください')
  const vs=t==='copilot'
  if(vs && config.version!==undefined&&config.version!==1&&
    !(JSON.isRawJSON(config.version)&&/^1(?:\.0+)?(?:[eE][+-]?0+)?$/.test(config.version.rawJSON)))throw Error('設定の版が異なります')
  if(vs)config.version??=1
  config.hooks ??= {}
  if(!obj(config.hooks))throw Error('hooks形式不正')
  if(JSON.stringify(config.hooks).includes('.ai-se/runtime/'))throw Error('管理対象外のAI-SE Hookが既にあります')
  const runner='.ai-se/runtime/hook.mjs'
  const start=t==='claude'?'node "${CLAUDE_PROJECT_DIR}/'+runner+'" claude':'node '+runner+' '+t
  for (const phase of ['pre','post']) {
    const name=(vs?phase:phase==='pre'?'Pre':'Post')+'ToolUse'
    const event=config.hooks[name]??=[]
    if(!Array.isArray(event))throw Error('Hook形式不正')
    const command=start+' '+phase
    event.push(vs?{type:'command',command,timeoutSec:10}:{hooks:[{type:'command',command,timeout:10}]})
  }
  return json(config)
}
function catalog(candidate) {
  const source=key=>candidate?candidate.files.get(key):get(base,key)
  // Only copy reviewed entries. The source checkout can also contain local settings and drafts.
  const list=candidate?[...candidate.files.keys()]:parseJson(get(base,'tools/sources.json'))
  if(!Array.isArray(list)||!list.every(k=>typeof k==='string')||
    new Set(list.map(k=>k.toLowerCase())).size!==list.length)throw Error('配布一覧不正')
  const skills=list.filter(k=>k.startsWith('skills/'))
  const roles=list.filter(k=>k.startsWith('roles/'))
  if(!roles.length||!skills.length||skills.some(k=>!skills.includes(k.split('/').slice(0,2).join('/')+'/SKILL.md')))
    throw Error('配布項目不足')
  if(roles.some(k=>!/^roles\/ai-se-[a-z0-9-]+\.md$/.test(k)))throw Error('役割ファイル名不正')
  return {source,skills,roles}
}
export async function standalone(args){
  const {source,skills,roles}=catalog()
  const files=new Map()
  for(const key of skills){
    if(!allowed('.agents/'+key,['codex']))throw Error('配布項目不正 '+key)
    if(key!=='skills/ai-se-skill-factory/references/commands.md')
      files.set(key,Buffer.from(standaloneGuide(key,source(key))))
  }
  for(const key of roles){
    const id=key.slice(6,-3), body=standaloneGuide(key,source(key))
    for(const t of products)files.set('agents/'+t+'/'+id+suffix(t),Buffer.from(agent(t,id,body)))
  }
  if(!args[0]?.endsWith('.zip'))return installStandalone(args,files)
  const [output,apply,...rest]=args
  if(rest.length||(apply!==undefined&&apply!=='--apply')||output.startsWith('-'))throw Error('standalone NEW.zip [--apply]')
  if(fs.lstatSync(output,{throwIfNoEntry:false}))throw Error('出力先が既にあります')
  const {pack}=await import('../office/package.mjs')
  files.set('manifest.json',Buffer.from(json(Object.fromEntries([...files].map(([k,v])=>[k,digest(v)])))))
  files.set('install.mjs',Buffer.from(get(base,'src/standalone.mjs')))
  files.set('README.md',Buffer.from(get(base,'docs/standalone.md')))
  const bytes=pack(files)
  if(apply)fs.writeFileSync(output,bytes,{flag:'wx'})
  return {output,apply:!!apply,sha256:digest(bytes),files:files.size}
}
function bundle(targets,original,candidate) {
  const {source,skills,roles}=catalog(candidate)
  const out={}
  for(const k of runtime){
    const key=runtimeSource(k)
    out[k]=['src/guard.mjs','src/harness.mjs'].includes(key)?get(base,key):source(key)
  }
  for(const t of targets) {
    const [folder,agents,hooks]=platforms[t]
    // VS Code also discovers .agents/skills and .claude/skills.
    if(ownsSkills(t,targets))for(const key of skills)out[folder+key.slice(6)]=guide(key,source(key))
    for(const key of roles) {
      const id=key.slice(6,-3)
      out[agents+'/'+id+suffix(t)]=agent(t,id,guide(key,source(key)))
    }
    out[hooks]=addHooks(t,original[hooks]??null)
  }
  for(const [k,v] of Object.entries(out))if(!allowed(k,targets)||typeof v!=='string')throw Error('配布項目不正 '+k)
  return out
}

function validateRecord(record) {
  if(!obj(record)||typeof record.version!=='string'||!/^\d+\.\d+\.\d+$/.test(record.version)||
    !obj(record.files)||!obj(record.original))throw Error('台帳形式不正')
  const {products:targets,files,original}=record
  validate(targets)
  const keys=Object.keys(files)
  if(new Set(keys.map(k=>k.toLowerCase())).size!==keys.length)throw Error('台帳パス重複')
  for(const [k,h] of Object.entries(files)) {
    if(!allowed(k,targets)||typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h))throw Error('台帳項目不正')
  }
  if(Object.hasOwn(files,runtime[2])!==Object.hasOwn(files,runtime[3]))throw Error('品質検査の配布項目不足')
  if(legacyRuntime.some(k=>!Object.hasOwn(files,k)))throw Error('台帳項目不足')
  for(const [k,v] of Object.entries(original)) {
    if(!targets.some(t=>platforms[t][2]===k)||typeof v!=='string')throw Error('復元項目不正')
  }
  for(const t of targets) {
    const [skills,agents,hooks]=platforms[t]
    if(!keys.some(k=>k.startsWith(agents+'/'))||
       (ownsSkills(t,targets)&&!keys.some(k=>k.startsWith(skills+'/')&&k.endsWith('/SKILL.md'))))
      throw Error('台帳項目不足')
    const legacyNumbers=/^0\.(?:[1-9]|1[0-4])\.0$/.test(record.version)
    if(hash(addHooks(t,original[hooks]??null,legacyNumbers))!==files[hooks])throw Error('復元設定不一致')
  }
}
const recoveryHash=(record,backup)=>digest(JSON.stringify([record.version,record.products,record.files,record.original,hash(backup)]))
function state(read) {
  const raw=read(manifest)
  if(raw===null)return {}
  const current=parseJson(raw)
  validateRecord(current)
  const backup=read(previous)
  // v0.1 and v0.2 have no checksum binding the original bytes and the previous generation.
  if((Object.hasOwn(current,'recoveryHash')||!/^0\.[12]\./.test(current.version))&&
    current.recoveryHash!==recoveryHash(current,backup))throw Error('復元設定またはバックアップ不一致')
  if(backup===null)return {current}
  const saved=parseJson(backup)
  if(!obj(saved)||!obj(saved.files))throw Error('バックアップ形式不正')
  validateRecord(saved.record)
  if(JSON.stringify(saved.record.products)!==JSON.stringify(current.products)||
     JSON.stringify(saved.record.original)!==JSON.stringify(current.original))throw Error('異なる設定の台帳')
  if(Object.keys(saved.files).length!==Object.keys(saved.record.files).length)throw Error('バックアップ項目不一致')
  for(const [k,h] of Object.entries(saved.record.files)){
    if(typeof saved.files[k]!=='string'||hash(saved.files[k])!==h)throw Error('バックアップ不一致')
  }
  return {current,saved}
}
function drift(read,current) {
  const changed=Object.entries(current.files).filter(([k,h])=>hash(read(k))!==h).map(([k])=>k)
  if(read(marker)!=='*\n')changed.push(marker)
  return changed
}
export function doctor(dir) {
  const root=fs.realpathSync(dir)
  const read=k=>get(root,k)
  const {current}=state(read)
  const changed=current?drift(read,current):[]
  const {conflicts,parallel}=loadPolicy(root)
  const warnings=['実行時の信頼設定・有効状態・タイムアウト時の制御は製品で確認してください']
  if(current?.products.includes('claude')&&current.products.includes('copilot')) warnings.push('VS CodeのClaude互換設定の重複を確認してください')
  return {harness:current?.files[runtime[2]]?'quality/v1':null,installed:!!current,version:current?.version,products:current?.products,changed,conflicts,parallel,warnings,
    filesMatch:!!current && !changed.length && !conflicts.length}
}

function plan(operation,dir,targets,apply,candidate) {
  const version=candidate?.version??release
  const root=fs.realpathSync(dir)
  if(!fs.statSync(root).isDirectory())throw Error('対象はディレクトリです')
  if(!['install','update','rollback','uninstall'].includes(operation))throw Error('不明な操作')
  // Plan from the same bytes used for validation, including existing user settings.
  const before=new Map()
  const read=k=>{
    if(!before.has(k))before.set(k,get(root,k))
    return before.get(k)
  }
  const {current:old,saved}=state(read)
  if(!old && operation!=='install')throw Error('未導入')
  if(old && drift(read,old).length)throw Error('ローカル変更あり。doctorで確認してください')
  targets=targets??old?.products??products
  validate(targets)
  if(old && JSON.stringify(targets)!==JSON.stringify(old.products))throw Error('製品変更は一度解除して再配置してください')
  const after={}
  const set=(k,v)=>{if(read(k)!==v)after[k]=v}
  const rotate=next=>{
    let backup=null
    if(old) {
      const {version,products,files,original}=old
      backup=json({record:{version,products,files,original},files:Object.fromEntries(Object.keys(files).map(k=>[k,read(k)]))})
      set(previous,backup)
    }
    set(manifest,json({...next,recoveryHash:recoveryHash(next,backup)}))
  }
  if(operation==='uninstall') {
    for(const k in old.files)set(k,old.original[k]??null)
    set(manifest,null);set(previous,null);set(marker,null)
  } else if(operation==='rollback') {
    if(!saved)throw Error('復帰可能な版なし')
    for(const k of new Set([...Object.keys(old.files),...Object.keys(saved.files)])){
      if(!Object.hasOwn(old.files,k)&&read(k)!==null)throw Error('復元先に別ファイルあり '+k)
      set(k,saved.files[k]??null)
    }
    rotate(saved.record)
  } else {
    if(!old && [marker,previous].some(k=>read(k)!==null))throw Error('既存の管理領域があります')
    const original=old?.original??{}
    if(!old) for(const t of targets) {
      const k=platforms[t][2],v=read(k)
      if(v!==null) original[k]=v
    }
    if(old&&old.version.split('.').map(n=>n.padStart(8,'0')).join('.')>version.split('.').map(n=>n.padStart(8,'0')).join('.'))
      throw Error('旧版への上書きはできません。更新元と --preview を確認してください')
    const bundleFiles=bundle(targets,original,candidate)
    set(marker,'*\n')
    const files={}
    for(const [k,v] of Object.entries(bundleFiles)){
      if(!old?.files[k] && !Object.hasOwn(original,k) && read(k)!==null) throw Error('同名ファイルあり '+k)
      files[k]=hash(v);set(k,v)
    }
    for(const k in old?.files)if(!files[k])set(k,null)
    if(!old||version!==old.version||Object.keys(after).length) {
      if(old&&operation==='install')throw Error('更新はupdateで実行してください')
      rotate({version,products:targets,files,original})
    }
  }
  const changes=Object.keys(after)
  const summary={operation,root,products:targets,apply,changes:changes.map(path=>({path,from:hash(before.get(path)),to:hash(after[path])}))}
  return {summary,root,before,after}
}

// Hold every project lock through the last read-back, including during compensation.
function commit(plans) {
  if(!plans.some(p=>Object.keys(p.after).length))return
  const locks=[],done=[]
  let failure
  try {
    for(const {root} of plans){
      const lock=pathAt(root,'.ai-se/deploy.lock')
      fs.mkdirSync(dirname(lock),{recursive:true,mode:0o700})
      const token=process.pid+' '+randomUUID()
      fs.writeFileSync(lock,token,{flag:'wx',mode:0o600})
      locks.push({root,lock,token})
    }
    for(const {root,before} of plans)for(const [k,prior] of before){
      if(get(root,k)!==prior)throw Error('処理中の変更 '+k)
    }
    for(const {root,before,after} of plans)for(const k of Object.keys(after)) {
      if(get(root,k)!==before.get(k))throw Error('処理中の変更 '+k)
      const mode=fs.statSync(pathAt(root,k),{throwIfNoEntry:false})?.mode
      const writtenMode=put(root,k,after[k])
      done.push({root,k,mode,prior:before.get(k),value:after[k],writtenMode})
    }
    for(const {root,token} of locks)if(get(root,'.ai-se/deploy.lock')!==token)throw Error('配布ロック変更')
    for(const {root,k,writtenMode} of done)
      if(fs.statSync(pathAt(root,k),{throwIfNoEntry:false})?.mode!==writtenMode)throw Error('書込後の権限変更 '+k)
    for(const {root,before,after} of plans)for(const [k,prior] of before){
      if(get(root,k)!==(Object.hasOwn(after,k)?after[k]:prior))throw Error('書込後の不一致 '+k)
    }
  } catch(error) {
    const failed=[]
    for(const {root,k,mode,prior,value,writtenMode} of done.reverse()){
      try{
        if(get(root,k)!==value||fs.statSync(pathAt(root,k),{throwIfNoEntry:false})?.mode!==writtenMode)throw Error()
        put(root,k,prior,mode)
        if(get(root,k)!==prior)throw Error()
      } catch {failed.push(join(root,k))}
    }
    failure=failed.length?new Error('自動復元未完了。要確認 '+failed.join(', '),{cause:error}):error
  } finally {
    for(const {root,lock,token} of locks.reverse()){
      try{
        if(get(root,'.ai-se/deploy.lock')!==token)throw Error()
        fs.unlinkSync(lock)
      }
      catch{failure=new Error((failure?.message??'書込完了')+'。ロック解除未完了 '+lock,{cause:failure})}
    }
  }
  if(failure)throw failure
}

export function deploy(operation,dir,targets,apply=false) {
  const p=plan(operation,dir,targets,apply)
  if(apply)commit([p])
  return p.summary
}
export async function deployPreview(operation,dir,targets,apply=false){
  if(!['install','update'].includes(operation))throw Error('候補版はinstallまたはupdateを指定してください')
  const {preview}=await import('./preview.mjs')
  const candidate=preview(base)
  const p=plan(operation,dir,targets,apply,candidate)
  if(apply)commit([p])
  return {...p.summary,version:candidate.version,harness:'quality/v1'}
}
export function fleet(spec,apply=false) {
  if(!obj(spec)||spec.version!==release||!Array.isArray(spec.targets)||!spec.targets.length||
     Object.keys(spec).some(k=>!['version','operation','targets'].includes(k)))throw Error('配布先または版不正')
  const roots=[]
  const contains=(a,b)=>{
    const path=relative(a,b)
    return !isAbsolute(path)&&path!=='..'&&!path.startsWith('..'+sep)
  }
  const plans=spec.targets.map(t=>{
    if(!obj(t)||typeof t.dir!=='string'||!t.dir.trim()||/^[\\/]{2}/.test(t.dir)||
       Object.keys(t).some(k=>!['dir','products'].includes(k)))throw Error('配布先不正')
    if(Object.hasOwn(t,'products'))validate(t.products)
    const root=fs.realpathSync(t.dir)
    if(roots.some(r=>contains(r,root)||contains(root,r)))throw Error('配布先重複または入れ子')
    roots.push(root)
    return plan(spec.operation,root,t.products,apply)
  })
  if(apply)commit(plans)
  return plans.map(p=>p.summary)
}

// Direct placement never merges settings or claims an existing file for later deletion.
export function direct(dir,targets,{expected,remove=false,apply=false}={}) {
  validate(targets)
  const root=fs.realpathSync(dir)
  if(!fs.statSync(root).isDirectory())throw Error('対象はディレクトリです')
  const before=new Map(),after={}
  for(const k of [manifest,previous,marker]){
    if(get(root,k)!==null)throw Error('管理領域あり。インストーラーで確認してください')
    before.set(k,null)
  }
  const files=Object.entries(bundle(targets,{})).map(([path,text],i)=>{
    const value=get(root,path)
    before.set(path,value)
    if(value!==text&&(remove||value!==null))throw Error('配置先の内容が異なります '+path)
    const added=remove?expected?.files?.[i]?.added===true:value===null
    if(added)after[path]=remove?null:text
    return {path,sha256:hash(text),added}
  })
  const receipt={format:'ai-se/direct/v1',version:release,root,products:targets,files}
  if((apply||remove||expected!==undefined)&&!isDeepStrictEqual(expected,receipt))throw Error('直接配置計画の不一致')
  if(apply)commit([{root,before,after}])
  return receipt
}

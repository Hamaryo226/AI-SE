// Also shipped as install.mjs in the portable ZIP. Keep imports Node-only.
import fs from 'node:fs'
import {dirname,join,relative,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'

export const platforms={
  codex: ['.agents/skills','.codex/agents','.codex/hooks.json'],
  claude:['.claude/skills','.claude/agents','.claude/settings.json'],
  copilot:['.github/skills','.github/agents','.github/hooks/ai-se.json']
}
export const suffix=t=>t==='copilot'?'.agent.md':t==='codex'?'.toml':'.md'
const usage='DIR --product=codex|claude|copilot [--skills=ID,...] [--agents=ID,...] [--apply]'
const stat=p=>fs.lstatSync(p,{throwIfNoEntry:false})
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const idPattern=/^ai-se-[a-z0-9]+(?:-[a-z0-9]+)*$/
function regular(root,key){
  let path=root
  for(const part of key.split('/')){
    path=join(path,part)
    if(stat(path)?.isSymbolicLink())throw Error('リンクを検出 '+key)
  }
  const s=stat(path)
  if(s&&(!s.isFile()||s.nlink!==1))throw Error('通常ファイル以外 '+key)
  return s?fs.readFileSync(path):null
}
function parse([dir,...options]){
  const flags=new Map()
  for(const arg of options){
    const match=/^--(product|skills|agents)=(.+)$/.exec(arg)
    const key=arg==='--apply'?'apply':match?.[1]
    if(!key||flags.has(key))throw Error(usage)
    flags.set(key,match?.[2]??true)
  }
  const product=flags.get('product')
  if(!dir||dir.startsWith('-')||!Object.hasOwn(platforms,product))throw Error(usage)
  const all=!flags.has('skills')&&!flags.has('agents')
  function selected(key){
    if(all)return null
    const ids=flags.get(key)?.split(',')??[]
    if(ids.some(id=>!idPattern.test(id))||new Set(ids).size!==ids.length)throw Error(usage)
    return ids
  }
  return {dir,product,skills:selected('skills'),agents:selected('agents'),apply:flags.has('apply')}
}
function choose(files,{product,skills,agents},load){
  const [skillDir,agentDir]=platforms[product], ext=suffix(product)
  const plan=new Map()
  for(const key of files.keys()){
    const [kind,name,filename,...rest]=key.split('/')
    if(kind==='skills'){
      if(!idPattern.test(name)||!/^skills\/[^/]+\/(SKILL\.md|(?:references|assets|scripts)\/(?:[\w-]+\/)*[\w-]+\.(?:md|mjs|csv|json|txt))$/.test(key))
        throw Error('スキルのパス不正 '+key)
      if(!skills||skills.includes(name))plan.set(skillDir+key.slice(6),load(key))
    }else if(kind==='agents'&&name===product){
      const id=filename?.slice(0,-ext.length)
      if(rest.length||!filename?.endsWith(ext)||!idPattern.test(id))throw Error('役割のパス不正 '+key)
      if(!agents||agents.includes(id))plan.set(agentDir+'/'+filename,load(key))
    }
  }
  for(const id of skills??[])if(!plan.has(skillDir+'/'+id+'/SKILL.md'))throw Error('未知のスキル '+id)
  for(const id of agents??[])if(!plan.has(agentDir+'/'+id+ext))throw Error('未知の役割 '+id)
  if(!plan.size)throw Error('配布項目なし')
  return plan
}
export function installStandalone(args,files,load=key=>files.get(key)){
  const options=parse(args), {dir,product,apply}=options
  const root=resolve(dir),plan=choose(files,options,load)
  if(!stat(root)?.isDirectory()||stat(join(root,'.ai-se')))throw Error('管理領域のない既存ディレクトリを指定してください')
  const changes=[]
  for(const [key,bytes] of plan){
    const old=regular(root,key)
    if(old===null)changes.push(key)
    else if(!bytes.equals(old))throw Error('既存の内容が異なります '+key)
  }
  // Do not mix the new skill with local scripts, drafts or stale references.
  for(const key of plan.keys()){
    if(!key.endsWith('/SKILL.md'))continue
    const folder=dirname(key),path=join(root,folder)
    if(!stat(path))continue
    for(const item of fs.readdirSync(path,{recursive:true,withFileTypes:true})){
      if(item.isDirectory())continue
      const rel=relative(root,join(item.parentPath,item.name)).replaceAll('\\','/')
      if(!plan.has(rel))throw Error('既存スキルに別のファイルがあります '+rel)
    }
  }
  const created=[],folders=[]
  if(apply)try{
    for(const key of changes){
      const path=join(root,key)
      if(regular(root,key)!==null)throw Error('処理中に変更されました '+key)
      let parent=root
      for(const part of key.split('/').slice(0,-1)){
        parent=join(parent,part)
        const s=stat(parent)
        if(s?.isDirectory())continue
        if(s)throw Error('配置先のディレクトリが不正 '+key)
        fs.mkdirSync(parent)
        folders.push(parent)
      }
      const fd=fs.openSync(path,'wx')
      try{
        created.push({key,ino:fs.fstatSync(fd).ino})
        fs.writeFileSync(fd,plan.get(key))
      }finally{fs.closeSync(fd)}
    }
  }catch(error){
    for(const {key,ino} of created.reverse()){
      const path=join(root,key)
      const s=stat(path)
      if(s?.ino===ino&&s.isFile()&&s.nlink===1&&plan.get(key).subarray(0,s.size).equals(regular(root,key)))fs.unlinkSync(path)
    }
    for(const path of folders.reverse()){
      try{fs.rmdirSync(path)}catch(e){if(!['ENOTEMPTY','EEXIST','ENOENT'].includes(e.code))throw e}
    }
    throw error
  }
  return {root,product,apply,changes,unchanged:plan.size-changes.length}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    const args=process.argv.slice(2)
    if(!args.length||args[0]==='--help')console.log('node install.mjs '+usage)
    else{
      const root=import.meta.dirname
      const manifest=new Map(Object.entries(JSON.parse(regular(root,'manifest.json'))))
      const result=installStandalone(args,manifest,key=>{
        const bytes=regular(root,key)
        if(!bytes||hash(bytes)!==manifest.get(key))throw Error('同梱ファイルが不足または変更されています '+key)
        return bytes
      })
      console.log(JSON.stringify(result,null,2))
    }
  }catch(error){console.error(error.message);process.exitCode=1}
}

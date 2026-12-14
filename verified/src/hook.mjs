import { isAbsolute, relative, resolve, sep } from 'node:path'
import { realpathSync, lstatSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {controlBytes,parseJson,loadPolicy} from './policy.mjs'

const object = x => x && typeof x==='object' && !Array.isArray(x)
const restricted = /(^|\/)(\.git|\.ai-se|\.github|\.claude|\.agents|\.codex|\.vscode|\.env[^/]*|\.npmrc|\.ssh|[^/]*\.(pem|key|pfx))($|\/)/i
// Resolving ".." first would discard the component whose identity matters.
function parentSteps(root,cwd,path) {
  const value=sep==='\\'?path.replaceAll('/',sep):path
  if(!value.split(sep).includes('..'))return true
  const absolute=isAbsolute(value)
  if(absolute&&!value.startsWith(root+sep))return false
  let current=absolute?root:cwd
  for(const part of (absolute?value.slice(root.length+1):value).split(sep)){
    if(!part||part==='.')continue
    if(part==='..'&&current===root)return false
    if(part!=='..'&&(/[:\\]|[ .]$/.test(part)||restricted.test(part)))return false
    current=resolve(current,part)
    if(lstatSync(current,{throwIfNoEntry:false})?.isSymbolicLink())return false
  }
  return true
}
function localPath(root, cwd, path, directory=false, readOnly=false) {
  if (typeof path!=='string' || !path.trim() || /[\x00-\x1f]|^[\\/]{2}/.test(path)||!parentSteps(root,cwd,path)) return false
  const rel=relative(root,resolve(cwd,path))
  if(directory && rel==='')return true
  if (!rel || isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep)) return false
  const parts=rel.split(sep)
  const bundled=readOnly && /^\.(?:agents|claude|github)\/skills\/ai-se-[a-z0-9-]+\/(?:SKILL\.md|(?:assets|references|scripts)\/[a-zA-Z0-9_.-]+)$/.test(parts.join('/'))
  if (restricted.test(parts.slice(bundled?1:0).join('/'))) return false
  let current=root
  for (const part of parts) {
    if (/[:\\]|[ .]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) return false
    current=resolve(current,part)
    const stat=lstatSync(current,{throwIfNoEntry:false})
    if(stat && !(stat.isDirectory() || (stat.isFile() && stat.nlink===1)))return false
  }
  return true
}
function event(root,input) {
  if(!object(input) || (input.tool_name!==undefined && input.toolName!==undefined) ||
     (input.tool_input!==undefined && input.toolArgs!==undefined))throw Error()
  const tool=(input.tool_name??input.toolName).toLowerCase()
  let args=input.tool_input??input.toolArgs
  if(typeof args==='string') args=parseJson(args)
  if(!object(args)||!tool||input.cwd!==undefined&&
     (typeof input.cwd!=='string'||!input.cwd||/^[\\/]{2}/.test(input.cwd)))throw Error()
  const cwd=realpathSync(input.cwd??root)
  const rel=relative(root,cwd)
  if(isAbsolute(rel)||rel.split(sep)[0]==='..'||!lstatSync(cwd).isDirectory())throw Error()
  return {tool,args,cwd}
}
const filenames=args=>[args.path,args.file_path,args.filePath].filter(p=>p!==undefined)
function check(root,input) {
  const policy=loadPolicy(root)
  const {tool,args,cwd}=event(root,input)
  if(policy.denyTools.includes(tool))return '対象外のツールまたは不正な入力'
  if (['bash','powershell','exec_command','shell','shell_command','run_in_terminal'].includes(tool)) {
    const commands=[args.command,args.cmd].filter(x=>x!==undefined)
    if(commands.length!==1 || typeof commands[0]!=='string')return 'コマンド不明'
    if((args.workdir && realpathSync(args.workdir)!==cwd) || args.cwd || args.shell || args.sandbox_permissions==='require_escalated') return '実行環境の変更は要確認'
    if(policy.conflicts.some(key=>key.endsWith('.commands')))return '実行コマンドの規約に競合があります'
    if(!policy.commands.includes(commands[0])) {
      // A single literal read of a packaged skill is needed by CLI clients.
      const m=/^(?:cat|Get-Content) (['"]?)([a-zA-Z0-9_./:\\ \u3000-\u9fff-]+)\1$/.exec(commands[0])
      const key=m && relative(root,resolve(cwd,m[2])).split(sep).join('/')
      if(!m || (!m[1] && m[2].includes(' ')) || !/^\.(agents|claude|github)\/skills\//.test(key) ||
         !localPath(root,cwd,m[2],false,true)) return '実行許可リスト外。人間が対象と副作用を確認してください'
    }
    return
  }
  const allowed=p=>localPath(root,cwd,p)
  if(['write','edit','multiedit','create','create_file','replace_string_in_file','read','read_file','view'].includes(tool)) {
    const paths=filenames(args)
    if(paths.length!==1 || !localPath(root,cwd,paths[0],false,['read','read_file','view'].includes(tool))) return '保護対象または対象外のパス'
    return
  }
  if(tool==='apply_patch') {
    const paths=patchPaths(args,false)
    if(!paths?.every(allowed))return '変更先を要確認'
    return
  }
  if (['glob','grep','list_dir'].includes(tool)&&localPath(root,cwd,args.path??'.',true) && !args.url) return
  return '未分類の操作。案件の承認経路を使用してください'
}

// Extract targets only. The host validates and applies the actual diff.
function patchPaths(args,after) {
  const patches=[args.patch,args.input,args.command].filter(x=>x!==undefined)
  if(patches.length!==1||typeof patches[0]!=='string')return
  const lines=patches[0].replace(/\r?\n$/,'').split(/\r?\n/)
  if(lines[0]==='*** Begin Patch'){
    if(lines.pop()!=='*** End Patch')return
    lines.shift()
  }else if(!after)return
  const paths=[]
  let seen=false
  for(const [i,line] of lines.entries()){
    if(!line.startsWith('***')||line==='*** End of File')continue
    const match=/^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/.exec(line)
    if(!match||match[2]!==match[2].trim())return
    if(match[1]==='Move to'){
      if(!lines[i-1]?.startsWith('*** Update File: '))return
      if(after)paths.pop()
    }
    if(!after||match[1]!=='Delete File')paths.push(match[2])
    seen=true
  }
  return seen?paths:undefined
}

function inspect(root,input) {
  const {tool,args,cwd}=event(root,input)
  if(!['write','edit','multiedit','create','create_file','replace_string_in_file','apply_patch'].includes(tool))return
  const paths=tool==='apply_patch'?patchPaths(args,true):filenames(args)
  if(!paths||tool!=='apply_patch'&&paths.length!==1)return '変更先を再確認してください。'
  if(paths.length>40)return '変更ファイルが40件を超えました。独立した差分検査が必要です。'
  for(const path of paths){
    if(!localPath(root,cwd,path))return '変更先を再確認してください。'
    const file=resolve(cwd,path)
    const info=lstatSync(file,{throwIfNoEntry:false})
    if(!info?.isFile() || info.size>512*1024) return '変更後の検査を一部省略しました。差分を確認してください。'
    const bytes=controlBytes(file,512*1024)
    if(/^<<<<<<< |^>>>>>>> /m.test(bytes.toString('utf8')))return '変更後にマージ競合の印が残っています。'
    if(/\.json$/i.test(path)) {
      try { parseJson(bytes) } catch {return '変更後のJSONを解析できません。'}
    }
  }
}

export function respond(adapter,root,input,phase='pre') {
  if(phase==='post') {
    let additionalContext
    try { additionalContext=inspect(root,input) } catch { additionalContext='変更後検査を実行できません。' }
    if(!additionalContext)return {}
    return adapter==='copilot'?{additionalContext}:{hookSpecificOutput:{hookEventName:'PostToolUse',additionalContext}}
  }
  let reason
  try { reason=check(root,input) } catch { reason='入力または規約を解析できません' }
  // Never grant access. A neutral response keeps the host's own permission checks.
  if(!reason) return {}
  const decision={permissionDecision:'deny',permissionDecisionReason:'AI-SE '+reason}
  return adapter==='copilot' ? decision : {hookSpecificOutput:{hookEventName:'PreToolUse',...decision}}
}

if (process.argv[1] && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  const root=fileURLToPath(new URL('../../',import.meta.url))
  let input
  try {
    const chunks=[]
    let size=0
    for await (const chunk of process.stdin) {
      size+=chunk.length
      if(size>4*1024*1024) throw Error()
      chunks.push(chunk)
    }
    input=parseJson(Buffer.concat(chunks))
  } catch { input=null }
  console.log(JSON.stringify(respond(process.argv[2],realpathSync(root),input,process.argv[3])))
}

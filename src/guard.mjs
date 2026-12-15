// Installed as hook.mjs. The original standalone policy adapter is retained
// byte-for-byte as base-hook.mjs for replay of the historical observations.
import {realpathSync} from 'node:fs'
import {relative,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseJson,resolvePolicy} from './policy.mjs'
import {preflight} from './harness.mjs'

const reads=new Set(['read','read_file','view','glob','grep','list_dir'])
const shells=new Set(['bash','powershell','exec_command','shell','shell_command','run_in_terminal'])
function inspect(root,input){
  // Called only after the base adapter has parsed, classified and checked paths.
  const tool=(input.tool_name??input.toolName).toLowerCase()
  if(reads.has(tool))return
  const raw=input.tool_input??input.toolArgs
  const args=typeof raw==='string'?parseJson(raw):raw
  if(shells.has(tool)){
    const command=args.cmd??args.command
    if(resolvePolicy().commands.includes(command))return
    if(/^(cat|Get-Content) ['"]?\.(agents|github|claude)\/skills\/[a-zA-Z0-9_./-]+['"]?$/.test(command))return
    preflight(root)
    return
  }
  const {plan}=preflight(root)
  const cwd=realpathSync(input.cwd??root)
  const targets=tool==='apply_patch'
    ?Array.from((args.patch??args.input??args.command).split(/\r?\n/),line=>
      /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/.exec(line)?.[1]).filter(Boolean)
    :[args.path??args.file_path??args.filePath]
  const allowed=new Set([...plan.sources,...plan.tests])
  if(!targets.length||!targets.every(path=>allowed.has(relative(root,resolve(cwd,path)).split(sep).join('/'))))
    return '品質計画の対象外です。変更範囲を再確認してください'
}
export function guard(respond,adapter,root,input,phase){
  const result=respond(adapter,root,input,phase)
  if(phase==='post'||Object.keys(result).length)return result
  let reason
  try{reason=inspect(root,input)}catch{reason='品質計画が未検証です。quality preflight を確認してください'}
  if(!reason)return result
  const deny={permissionDecision:'deny',permissionDecisionReason:'AI-SE '+reason}
  return adapter==='copilot'?deny:{hookSpecificOutput:{hookEventName:'PreToolUse',...deny}}
}
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
  const {respond}=await import('./base-hook.mjs')
  const root=realpathSync(fileURLToPath(new URL('../../',import.meta.url)))
  let input
  try{
    const chunks=[]
    let size=0
    for await(const bytes of process.stdin){
      size+=bytes.length
      if(size>4194304)throw Error()
      chunks.push(bytes)
    }
    input=parseJson(Buffer.concat(chunks))
  }catch{input=null}
  console.log(JSON.stringify(guard(respond,process.argv[2],root,input,process.argv[3])))
}

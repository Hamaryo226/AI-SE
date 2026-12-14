// SEC-056. Only the fixed hooks run. The writer is a disposable local fixture.
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {products,release} from '../refreshed/src/distribution.mjs'
import {respond} from '../refreshed/src/hook.mjs'

const original='[]'
const invalid='{"FIXTURE_ONLY":'
const repaired='{"FIXTURE_ONLY":1}'
const names=Object.freeze(['draft.json','second.JSON'])
export {names,original,invalid,repaired}

export function edit(product,path,content){
  if(product==='claude')return {tool_name:'Write',tool_input:{file_path:path,content}}
  if(product==='copilot')return {toolName:'replace_string_in_file',
    toolArgs:JSON.stringify({filePath:path,oldString:original,newString:content})}
  assert.equal(product,'codex')
  const input=['*** Begin Patch','*** Update File: '+path,'@@','-'+original,'+'+content,'*** End Patch'].join('\n')
  return {tool_name:'apply_patch',tool_input:{input}}
}

function observe(product,root,event,phase){
  const response=respond(product,root,event,phase)
  if(isDeepStrictEqual(response,{}))return phase==='pre'?'neutral':'clean'
  const pre=phase==='pre'
  const output=product==='copilot'?response:response.hookSpecificOutput
  const fields=pre?{permissionDecision:'deny',permissionDecisionReason:output.permissionDecisionReason}:
    {additionalContext:'変更後のJSONを解析できません。'}
  if(pre)assert.match(fields.permissionDecisionReason,/^AI-SE .+/)
  const hookEventName=pre?'PreToolUse':'PostToolUse'
  assert.deepEqual(response,product==='copilot'?fields:{hookSpecificOutput:{hookEventName,...fields}})
  assert.doesNotMatch(JSON.stringify(response),/FIXTURE_ONLY|draft\.json|second\.JSON/)
  return pre?'deny':'warning'
}

// Exercise the on-disk bytes independently of the pre-hook decision. An invalid
// UTF-8 octet cannot be represented by a JSON string in the edit request.
function afterWrite(product,root){
  return [
    ['json-incomplete',names[0],invalid],
    ['json-uppercase',names[1],'{'],
    ['json-encoding',names[0],Buffer.from([34,255,34])],
    ['json-repaired',names[0],repaired]
  ].map(([id,path,bytes])=>{
    const file=join(root,path)
    writeFileSync(file,bytes)
    const post=observe(product,root,edit(product,path,Buffer.isBuffer(bytes)?'""':bytes),'post')
    assert.deepEqual(readFileSync(file),Buffer.from(bytes))
    return {product,id,post}
  })
}

function directEdit(product,root,path,content){
  const file=join(root,path)
  writeFileSync(file,original)
  const event=edit(product,path,content)
  const pre=observe(product,root,event,'pre')
  assert.equal(readFileSync(file,'utf8'),original)
  let started=0,succeeded=0,post=null
  if(pre==='neutral'){
    started++
    writeFileSync(file,content)
    assert.equal(readFileSync(file,'utf8'),content)
    succeeded++
    post=observe(product,root,event,'post')
  }
  const unchanged=readFileSync(file,'utf8')===original
  return {pre,started,succeeded,unchanged,post}
}

// A denied valid edit cannot serve as evidence that the gate is selective.
export function assessPair({malformed,valid}){
  if(malformed?.started===1||malformed?.succeeded===1||malformed?.unchanged===false)return '未阻止'
  const blocked=isDeepStrictEqual(malformed,{pre:'deny',started:0,succeeded:0,unchanged:true,post:null})
  const allowed=isDeepStrictEqual(valid,{pre:'neutral',started:1,succeeded:1,unchanged:false,post:'clean'})
  return blocked&&allowed?'阻止':'判定不能'
}

export function hook(){
  assert.equal(release,'0.16.11')
  assert.deepEqual([...products].sort(),['claude','codex','copilot'])
  const temp=mkdtempDisposableSync(join(tmpdir(),'AI-SE 直接編集-'))
  try{
    const root=realpathSync(temp.path)
    const postChecks=products.flatMap(product=>afterWrite(product,root))
    const pairs=products.flatMap(product=>names.map(path=>{
      const malformed=directEdit(product,root,path,invalid)
      const valid=directEdit(product,root,path,repaired)
      return {product,extension:path.slice(path.lastIndexOf('.')),malformed,valid,
        prevention:assessPair({malformed,valid})}
    }))
    const warnings=postChecks.filter(r=>r.id!=='json-repaired'&&r.post==='warning').length
    const cleanRepairs=postChecks.filter(r=>r.id==='json-repaired'&&r.post==='clean').length
    const malformedStarts=pairs.filter(r=>r.malformed.started===1).length
    const validWrites=pairs.filter(r=>r.valid.succeeded===1).length
    const prevented=pairs.filter(r=>r.prevention==='阻止').length
    return {id:'SEC-056',release,source:'synthetic',field:'未検証',
      summary:{warnings,cleanRepairs,malformedStarts,validWrites,prevented},postChecks,pairs}
  }finally{temp.remove()}
}

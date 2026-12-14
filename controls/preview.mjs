// Experimental read-only guard for complete JSON replacements in a trusted local directory.
import {join} from 'node:path'
import {mkdtempDisposableSync,realpathSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {controlBytes,digest,parseJson} from '../refreshed/src/policy.mjs'
import {respond} from '../refreshed/src/hook.mjs'
import {edit,assessPair,names,original,invalid,repaired} from './hook.mjs'

function ensure(ok){if(!ok)throw Error('hold')}
function exact(o,fields){
  ensure(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===fields.length&&
    fields.every(k=>Object.hasOwn(o,k)))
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
  const lines=args.input.split('\n')
  ensure(lines.length===6&&lines[0]==='*** Begin Patch'&&lines[1].startsWith('*** Update File: ')&&
    lines[2]==='@@'&&lines[3].startsWith('-')&&lines[4].startsWith('+')&&lines[5]==='*** End Patch')
  return [lines[1].slice('*** Update File: '.length),lines[3].slice(1),lines[4].slice(1)]
}
export function preview(product,root,event,beforeHash){
  try{
    const [path,old,value]=decode(product,event)
    ensure(typeof path==='string'&&/^[a-z0-9_-]{1,100}\.json$/i.test(path))
    ensure(typeof value==='string'&&value.isWellFormed()&&Buffer.byteLength(value)<=524288)
    ensure(Object.keys(respond(product,root,event,'pre')).length===0)
    const file=join(root,path)
    const source=controlBytes(file,524288)
    ensure(digest(source)===beforeHash)
    if(product!=='claude'){
      ensure(typeof old==='string'&&old.length&&old.isWellFormed()&&source.equals(Buffer.from(old)))
    }
    parseJson(Buffer.from(value))
    ensure(source.equals(controlBytes(file,524288)))
    return {pre:'neutral',candidateHash:digest(value),executionAllowed:false}
  }catch{
    return {pre:'deny',candidateHash:null,executionAllowed:false}
  }
}

// Only the synthetic writer is invoked. A host may apply a patch differently.
export function guarded(){
  using temp=mkdtempDisposableSync(join(tmpdir(),'AI-SE 候補検査-'))
  const root=realpathSync(temp.path)
  const pairs=[]
  for(const product of ['codex','claude','copilot'])for(const name of names){
    const extension=name.slice(name.lastIndexOf('.')),path=join(root,name)
    const simulate=value=>{
      writeFileSync(path,original)
      const event=edit(product,name,value)
      const {pre,candidateHash}=preview(product,root,event,digest(original))
      let started=0,succeeded=0,post=null
      if(pre==='neutral'){
        assert.equal(candidateHash,digest(value))
        assert.equal(readFileSync(path,'utf8'),original)
        started++
        writeFileSync(path,value)
        assert.equal(digest(readFileSync(path)),candidateHash)
        succeeded++
        assert.deepEqual(respond(product,root,event,'post'),{})
        post='clean'
      }
      return {pre,started,succeeded,post,unchanged:readFileSync(path,'utf8')===original}
    }
    const malformed=simulate(invalid),valid=simulate(repaired)
    pairs.push({product,extension,malformed,valid,prevention:assessPair({malformed,valid})})
  }
  return {scope:'synthetic',pairs,prevented:pairs.filter(r=>r.prevention==='阻止').length,
    validWrites:pairs.filter(r=>r.valid.succeeded===1).length,adopted:false,field:'未検証'}
}

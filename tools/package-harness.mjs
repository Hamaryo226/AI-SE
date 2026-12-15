// Rehearse a clean checkout of only the inventory. Never refresh the old acceptance evidence in place.
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempDisposableSync,writeFileSync,readFileSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {read,controlBytes} from '../src/policy.mjs'
import {digest,unpack} from '../office/package.mjs'
const output=resolve(process.argv[2]??'AI-SE-harness-v1-preview.zip')
assert.match(output,/\.zip$/)
const temp=mkdtempDisposableSync(join(tmpdir(),'ai-se-build-'))
try{
  const stage=realpathSync(temp.path)
  const copy=(key,bytes)=>{
    const file=join(stage,key)
    mkdirSync(dirname(file),{recursive:true})
    writeFileSync(file,bytes,{flag:'wx'})
  }
  const inventory=read(join(base,'tools/sources.json'))
  for(const key of inventory){
    assert.match(key,/^(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9_.\/-]+$/)
    const file=join(base,key)
    assert.equal(realpathSync(file),file)
    copy(key,controlBytes(file))
  }
  const run=(...args)=>execFileSync(process.execPath,args,{cwd:stage,timeout:420000,maxBuffer:8388608})
  const proof=run('tools/verify.mjs')
  copy('evidence/local.json',proof)
  const bundle=JSON.parse(run('tools/pack.mjs','harness.zip'))
  const bytes=readFileSync(join(stage,'harness.zip'))
  assert.equal(digest(bytes),bundle.sha256)
  const entries=unpack(bytes)
  for(const key of inventory)assert.deepEqual(entries.get(key),controlBytes(join(base,key)))
  writeFileSync(output,bytes,{flag:'wx'})
  console.log(JSON.stringify({output,sha256:bundle.sha256,files:entries.size,trials:JSON.parse(proof).trials},null,2))
}finally{temp.remove()}

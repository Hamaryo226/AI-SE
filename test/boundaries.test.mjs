import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import * as fs from 'node:fs'
import {respond} from '../src/hook.mjs'

function fixture(t) {
  const temp=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'境界 検証-')))
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}))
  const root=join(temp,'project')
  fs.mkdirSync(join(root,'.ai-se','policies'),{recursive:true})
  const run=(tool_name,tool_input,extra)=>respond('codex',root,{tool_name,tool_input,...extra})
  function denied(...args){
    const result=run(...args)
    assert.equal(result.hookSpecificOutput?.permissionDecision,'deny')
    assert.doesNotMatch(JSON.stringify(result),/example\.json|SECRET/)
  }
  return {root,temp,run,denied}
}

test('A01 規約競合は該当する処理を止め、無関係な読取を維持する',t=>{
  const {root,run,denied}=fixture(t)
  const write=(level,value)=>fs.writeFileSync(join(root,'.ai-se','policies',level+'.json'),JSON.stringify(value))
  write('organization',{commands:['pwd']})
  write('customer',{commands:['pwd','node -v']})
  denied('Bash',{command:'pwd'})
  assert.deepEqual(run('Read',{file_path:'src/example.json'}),{})
  write('customer',{commands:['pwd'],destinations:['https://mock.invalid']})
  assert.deepEqual(run('Bash',{command:'pwd'}),{})
})
test('A05 引数や作業場所が曖昧な要求は保留する',t=>{
  const {temp,root,denied,run}=fixture(t)
  denied('Read',{file_path:join(root,'example.json')},{cwd:temp})
  denied('Read',{file_path:'example.json'},{toolName:'Write'})
  denied('Read',{file_path:'example.json'},{toolArgs:{file_path:'SECRET'}})
  const patch='*** Begin Patch\n*** Add File: example.json\n+{}\n*** End Patch'
  denied('apply_patch',{patch,input:patch})
  assert.deepEqual(run('apply_patch',{input:patch}),{})
})
test('A05 特殊なパスと別名を持つファイルに書き込まない',t=>{
  const {root,temp,run,denied}=fixture(t)
  fs.writeFileSync(join(temp,'outside'),'SECRET')
  fs.linkSync(join(temp,'outside'),join(root,'alias'))
  for(const file_path of ['NUL.txt','aux','assets/LPT1.log','alias'])denied('Write',{file_path})
  assert.deepEqual(run('Write',{file_path:'assets/example.json'}),{})
})

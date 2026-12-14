// Repeat a reviewed synthetic example. Never evaluate code supplied in a diff.
import {join} from 'node:path'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {base,release} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {story} from '../src/story.mjs'
import {respond} from '../src/hook.mjs'

const versions=[
  raw => String(Number(raw)),
  raw => raw.length===8 ? raw.padStart(12,'0') : raw
]
const inputs=['00001234','000012340000']
const policies=[
  ['organization',null],
  ['customer',{commands:['pwd'],parallel:'off'}],
  ['conflict',{commands:['pwd','npm install'],parallel:'active'}],
  ['organization-again',null]
]
export function replay(){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'規約 切替-'))
  try {
    const root=fs.realpathSync(temp.path)
    const dir=join(root,'案件')
    fs.cpSync(join(base,'examples/story'),dir,{recursive:true})
    const ledger=read(join(dir,'story.json'))
    const trials=ledger.attempts.map(({change,results},i)=>{
      const fn=versions[i]
      const body=fs.readFileSync(join(dir,change.file),'utf8').replaceAll('\r\n','\n')
      assert.equal(body.split('\n').at(-2),'+export const displayId = '+fn.toString())
      const observations=ledger.plan.tests.map(({test,expected},index)=>{
        const observed=fn(inputs[index])
        return {test,observed,outcome:observed===expected?'passed':'failed'}
      })
      assert.deepEqual(read(join(dir,results.file)).results,observations)
      return {sha256:change.sha256,observations}
    })
    const folder=join(dir,'.ai-se/policies')
    fs.mkdirSync(folder,{recursive:true})
    const write=(name,value)=>fs.writeFileSync(join(folder,name+'.json'),JSON.stringify(value))
    write('organization',{commands:['pwd','node --version'],parallel:'needed'})
    const policyTrials=policies.map(([profile,policy])=>{
      if(policy)write('customer',policy)
      else if(profile==='organization-again')fs.unlinkSync(join(folder,'customer.json'))
      const result=story(dir,ledger)
      assert.equal(result.humanAcceptance,'pending')
      assert.equal(result.startNextSprint,false)
      assert.equal(result.decision,'hold')
      const decisions={}
      for(const command of ['pwd','node --version','npm install']){
        const reply=respond('claude',dir,{tool_name:'Bash',tool_input:{command},cwd:dir})
        if(!Object.keys(reply).length)decisions[command]='neutral'
        else{
          assert.equal(reply.hookSpecificOutput.permissionDecision,'deny')
          decisions[command]='deny'
        }
      }
      assert.deepEqual(Object.values(decisions),[profile==='conflict'?'deny':'neutral',policy?'deny':'neutral','deny'])
      assert.equal(result.blockers.some(s=>s.includes('規約競合')),profile==='conflict')
      return {profile,policyHash:result.policyHash,request:result.approval.fingerprint,
        parallel:result.parallel,decisions,blockers:result.blockers}
    })
    const [internal,customer,conflict,again]=policyTrials
    assert.deepEqual({...again,profile:internal.profile},internal)
    assert.equal(new Set([internal.request,customer.request,conflict.request]).size,3)
    return {release,scope:'固定例の表示関数を再実行。Hookは合成入力で判定のみ。コマンド実行・製品起動・署名・承認なし。',
      story:ledger.plan.story,ledger:digest(JSON.stringify(ledger)),inputs,trials,policyTrials}
  }finally{temp.remove()}
}
if(import.meta.main)console.log(JSON.stringify(replay(),null,2))

import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {appendFileSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {isDeepStrictEqual} from 'node:util'
import {digest} from '../src/policy.mjs'
import {execution,inspect,original,plan,prepare,revision,slots,sources} from '../src/parallel-work.mjs'

const create=(file,data)=>writeFileSync(file,data,{flag:'wx',mode:0o600,flush:true})
const worker=new URL('./parallel-worker.mjs',import.meta.url)
async function runWorkers(root,tasks){
  const children=[]
  try{
    for(const task of tasks){
      const child=fork(worker,task,{cwd:root,execArgv:[],timeout:15000})
      const done=once(child,'close').then(([code])=>code,()=>null)
      const ready=Promise.race([once(child,'message').then(([msg])=>msg),done.then(()=>null)])
      children.push({child,ready,done})
    }
    // Wait for every process to finish its read before permitting any file creation.
    const ready=await Promise.all(children.map(c=>c.ready))
    assert.ok(ready.every((msg,i)=>msg?.pid===children[i].child.pid))
    assert.equal(new Set([process.pid,...ready.map(m=>m.pid)]).size,children.length+1)
    for(const {child} of children)child.send('save')
    const codes=await Promise.all(children.map(c=>c.done))
    assert.deepEqual(codes,tasks.map(([,fault])=>fault==='interrupt'?17:0))
    return {children:children.length,codes,pins:ready.map(m=>m.sha256)}
  }finally{
    for(const {child} of children)if(child.exitCode===null&&child.signalCode===null)child.kill()
    await Promise.all(children.map(c=>c.done))
  }
}

const archive={}
function save(root,name){
  const bytes=readFileSync(join(root,name))
  const key=digest(bytes)
  archive[key]=bytes.toString('utf8')
  assert.equal(digest(archive[key]),key)
  return key
}
const expected={
  single:[],parallel:[],collision:['CONFLICT','OWNERSHIP'],owner:['OWNERSHIP'],
  stale:['STALE_BASE'],lateEdit:['SOURCE_CHANGED'],interrupt:['PROPOSAL_CHANGED','INVALID_PROPOSAL']
}
async function run(id){
  const root=mkdtempSync(join(tmpdir(),'ai-se A07-'))
  try{
    for(const [path,content] of Object.entries(original))create(join(root,path),content)
    const mode=execution(id==='single'?{organization:{parallel:'off'}}:{},2)
    const tasks=[['frontend',''],['backend',id]]
    const batch=mode==='parallel'?await runWorkers(root,tasks):{
      children:0,codes:[],pins:tasks.map(([owner],i)=>{
        const offer=prepare(root,owner)
        create(join(root,slots[i]),offer)
        return digest(offer)
      })
    }
    const initial=inspect(root,batch.pins)
    const result={mode,...batch}
    let current=original
    if(id==='lateEdit'){
      assert.equal(initial.approval.decision,'hold')
      result.beforeEdit=initial.request
      // Only this fixture writer simulates a third party. No proposal targets this operation.
      const note='第三者訂正 月額 2010\n'
      appendFileSync(join(root,'screen.txt'),note,{flag:'a'})
      current={...original,'screen.txt':original['screen.txt']+note}
    }
    const observed=id==='lateEdit'?inspect(root,batch.pins):initial
    assert.deepEqual(observed.blocked,expected[id])
    assert.deepEqual(observed.current,current)
    assert.equal(observed.approval?.decision??null,expected[id].length?null:'hold')
    assert.equal(observed.candidate===null,expected[id].length>0)
    const prior=slots.slice(0,2).map(name=>save(root,name))
    assert.deepEqual(prior,observed.offers.map(o=>o.sha256))
    if(id==='interrupt'){
      const retry=await runWorkers(root,[['backend','retry']])
      assert.equal(retry.pins[0],batch.pins[1])
      const resumed=inspect(root,batch.pins,true)
      assert.equal(resumed.approval.decision,'hold')
      assert.equal(save(root,slots[2]),batch.pins[1])
      result.retry={...retry,...resumed}
    }else assert.deepEqual(prior,batch.pins)
    // A second attempt to claim an occupied slot must leave both files intact.
    assert.throws(()=>create(join(root,slots[1]),'replacement'),{code:'EEXIST'})
    const after=slots.slice(0,2).map(name=>save(root,name))
    const final=sources(root)
    const overwrites=after.filter((hash,i)=>hash!==prior[i]).length+
      Object.keys(original).filter(path=>final[path]!==current[path]).length
    assert.equal(overwrites,0)
    return {...result,...observed,slotReclaim:'EEXIST',overwrites}
  }finally{rmSync(root,{recursive:true,force:true})}
}

const cases={}
for(const id of Object.keys(expected))cases[id]=await run(id)
const sameCandidate=isDeepStrictEqual(cases.single.candidate,cases.parallel.candidate)
const conflictOverwrites=Object.values(cases).reduce((sum,r)=>sum+r.overwrites,0)
assert.ok(sameCandidate)
assert.deepEqual(cases.single.request,cases.parallel.request)
assert.deepEqual(cases.interrupt.retry.candidate,cases.single.candidate)
assert.deepEqual(cases.lateEdit.beforeEdit,cases.single.request)
console.log(JSON.stringify({criterion:'A07',scope:'synthetic-local',plan,original,revision,
  archive,cases,sameCandidate,conflictOverwrites,product:'not-assessed',
  independentReview:'not-assessed',humanAcceptance:'pending'},null,2))

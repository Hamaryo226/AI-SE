// T38 proposal only. Apply to one disposable unpacking, emit a unified diff, and compare old and revised behavior.
import {readFileSync,writeFileSync,mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {fork,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {candidate,digest} from './candidate.mjs'
using area=mkdtempDisposableSync(join(tmpdir(),'aise-t38-'))
const patchPath=resolve(process.argv[2])
const cwd=join(area.path,'lab-copy')
candidate(cwd)
const at=f=>join(cwd,f)
const hash=b=>createHash('sha256').update(b).digest('hex')
const input=JSON.stringify
const output={candidate:digest,variants:{},databaseRuns:0}
const model='lab/model.mjs',worker='tools/migration-worker.mjs',test='test/migration-audit.test.mjs'
let patch=''
function revise(name,pairs){
  const origin=readFileSync(at(name),'utf8')
  let text=origin
  for(const [a,b] of pairs){
    assert.equal(text.split(a).length,2,a)
    text=text.replace(a,()=>b)
  }
  const r=spawnSync('diff',['-u','-L','a/'+name,'-L','b/'+name,at(name),'-'],{input:text,encoding:'utf8'})
  assert.equal(r.status,1,r.stderr)
  patch+=r.stdout
  writeFileSync(at(name),text)
}
function apply(){
  revise(model,[['requireRule(Array.isArray(previous.rows) && staged.length <= source.length &&',
    'requireRule(Array.isArray(previous.rows) && staged.length <= source.length &&\n      previous.complete === (staged.length === source.length) &&']])
  revise(worker,[
    ['import {randomUUID}', 'import {randomUUID, createHash}'],
    ['function checkpoint({snapshot, initialize, limit, fault}) {',`const checksum = bytes => createHash('sha256').update(bytes).digest('hex')

// The single writer must retain the last acknowledged digest separately.
// If the reply was lost, reconcile before resuming with a new digest.
function checkpoint({snapshot, initialize, limit, fault, expectedCheckpoint}) {`],
    ["  const previous = initialize ? null : read('checkpoint')",`  const saved = initialize ? null : readFileSync('checkpoint')
  if (!initialize && checksum(saved) !== expectedCheckpoint) throw Error('CHECKPOINT_CHANGED')
  const previous = initialize ? null : JSON.parse(saved.toString('utf8'))`],
    ['complete:target.complete}', 'complete:target.complete, checkpointHash:checksum(bytes)}']
  ])
  revise(test,[
    ["import {fork}", "import {createHash} from 'node:crypto'\nimport {fork}"],
    ["  assert.deepEqual(await run({...job,initialize:true}),{from:0,to:2,complete:false})",`  const first = await run({...job,initialize:true})
  const sha = () => createHash('sha256').update(readFileSync(checkpoint)).digest('hex')
  assert.deepEqual(first,{from:0,to:2,complete:false,checkpointHash:sha()})
  await run(job,/CHECKPOINT_CHANGED/)
  job.expectedCheckpoint = first.checkpointHash`],
    ["  const damaged = JSON.parse(before)\n  damaged.register.pop()",`  const shorter = JSON.parse(before)
  shorter.rows.pop()
  shorter.register.pop()
  writeFileSync(checkpoint,JSON.stringify(shorter))
  await run(job,/CHECKPOINT_CHANGED/)
  assert.equal(readFileSync(checkpoint,'utf8'),JSON.stringify(shorter))
  const damaged = JSON.parse(before)
  damaged.register.pop()`],
    ['  await run(job,/BAD_CHECKPOINT/)',`  await run({...job,expectedCheckpoint:sha()},/BAD_CHECKPOINT/)`],
    ['  assert.deepEqual(await run(job),{from:2,to:4,complete:true})',`  const last = await run(job)
  assert.deepEqual(last,{from:2,to:4,complete:true,checkpointHash:sha()})
  await run(job,/CHECKPOINT_CHANGED/)
  assert.throws(()=>migrate(source,{...JSON.parse(before),complete:true}),/BAD_CHECKPOINT/)
  assert.throws(()=>migrate(source,{...migrate(source),complete:false}),/BAD_CHECKPOINT/)`]
  ])
}
async function exercise(revised){
  const kind=revised?'proposal':'sealed'
  const {fixture,migrate}=await import(pathToFileURL(at(model))+'?'+kind)
  const source=fixture()
  const dir=mkdtempDisposableSync(join(area.path,'worker-'))
  try{
    const file=join(dir.path,'checkpoint')
    const read=()=>readFileSync(file,'utf8')
    writeFileSync(join(dir.path,'source'),input(source))
    const job={kind:'checkpoint',snapshot:hash(input(source)),limit:2}
    async function invoke(params={},exit=0,pattern){
      const child=fork(at(worker),[],{cwd:dir.path,execArgv:[],timeout:10000,silent:true})
      const messages=[]
      let stderr=''
      child.stderr.on('data',b=>stderr+=b)
      child.on('message',m=>messages.push(m))
      const status=once(child,'close')
      child.send({...job,...params})
      const [code,signal]=await status
      assert.equal(signal,null)
      assert.equal(code,exit,stderr)
      if(pattern)assert.match(stderr,pattern)
      assert.equal(messages.length,exit===0?1:0)
      return messages[0]
    }
    const start=await invoke({initialize:true})
    const original=read()
    const pin=hash(original)
    const resume=revised?{expectedCheckpoint:start.checkpointHash}:{}
    if(revised)assert.equal(start.checkpointHash,pin)
    const inverted={...JSON.parse(original),complete:true}
    if(revised)assert.throws(()=>migrate(source,inverted),/BAD_CHECKPOINT/)
    else assert.equal(migrate(source,inverted).complete,true)
    writeFileSync(file,input(inverted))
    await invoke(revised?{expectedCheckpoint:hash(read())}:{},1,/BAD_COMPLETION/)
    assert.equal(read(),input(inverted))
    const short=JSON.parse(original)
    short.rows.pop();short.register.pop()
    assert.deepEqual(short,migrate(source,null,1))
    writeFileSync(file,input(short))
    if(!revised)assert.deepEqual(await invoke(),{from:1,to:3,complete:false})
    else{
      await invoke(resume,1,/CHECKPOINT_CHANGED/)
      assert.equal(read(),input(short))
    }
    writeFileSync(file,original)
    await invoke({...resume,fault:'partial'},71)
    assert.equal(read(),original)
    await invoke({...resume,fault:'lost'},72)
    const lost=read()
    assert.deepEqual(JSON.parse(lost),migrate(source))
    if(revised){
      await invoke(resume,1,/CHECKPOINT_CHANGED/)
      await invoke({},1,/CHECKPOINT_CHANGED/)
      assert.equal(read(),lost)
      // Synthetic reconciliation against literal original rows, never auto-trust a new on-disk digest.
      const done=JSON.parse(lost)
      assert.deepEqual(done.rows.map(r=>[r.tenant,r.branch,r.memberId,r.contract,r.feeYen]),[
        ['A','01','000000001234','K0001',1005],['A','02','000000000001','K0002',8499],
        ['B','01','000000001234','K0003',5000],['B','02','000099999999','K0004',1100]])
      assert.deepEqual(done.register.map(r=>[r.tenant,r.legacyId,r.memberId]),[
        ['A','00001234','000000001234'],['A','00000001','000000000001'],
        ['B','00001234','000000001234'],['B','99999999','000099999999']])
      assert.equal(done.complete,true)
      const same=await invoke({expectedCheckpoint:hash(lost)})
      assert.deepEqual(same,{from:4,to:4,complete:true,checkpointHash:hash(lost)})
      assert.equal(read(),lost)
    }
    output.variants[kind]={modelRejectedInversion:revised,workerRejectedInversion:true,
      workerRejectedShortened:revised,partialUnpublished:true,lostReplyCommitted:true,staleDigestRejected:revised?true:null,
      reconciledAndRepeated:revised?true:null}
  }finally{dir.remove()}
}
await exercise(false)
apply()
await exercise(true)
// Regenerate the lab evidence from revised inputs, never transplant the old timings.
const prior=JSON.parse(readFileSync(at('lab/evidence.json')))
const run=spawnSync(process.execPath,['lab/run.mjs'],{encoding:'utf8',cwd})
assert.equal(run.status,0,run.stderr)
const fresh=JSON.parse(run.stdout)
assert.deepEqual(fresh.steps,prior.steps)
assert.notEqual(fresh.inputSha256,prior.inputSha256)
writeFileSync(at('lab/evidence.json'),run.stdout)
output.model={previousInput:prior.inputSha256,newInput:fresh.inputSha256,unchangedSteps:fresh.steps.length}
const tests=['test/lab.test.mjs','test/contracts.test.mjs',test]
const result=spawnSync(process.execPath,['--test','--test-reporter=tap',...tests],{encoding:'utf8',cwd})
assert.equal(result.status,0,result.stderr+result.stdout.split('\n').filter(l=>l.includes('not ok')||l.includes('error:')).join('\n'))
const passed=Number(result.stdout.match(/^# pass (\d+)/m)?.[1])
assert.ok(passed>0)
assert.match(result.stdout,/^# skipped 0$/m)
writeFileSync(patchPath,patch)
output.proposal={tests,passed,sha256:hash(patch)}
console.log(JSON.stringify(output,null,2))

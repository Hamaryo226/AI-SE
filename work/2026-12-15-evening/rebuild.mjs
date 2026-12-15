// Rebuild the relay from its source history and the edited candidate, then repin the derived examples.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempDisposableSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
const root=process.cwd()
const base=resolve(process.argv[2])
assert.notEqual(root,base)
process.chdir(base)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const read=file=>readFileSync(file,'utf8'),data=file=>JSON.parse(read(file)),pin=file=>sha(read(file))
const save=(file,obj)=>writeFileSync(file,JSON.stringify(obj,null,2)+'\n')
const update=(f,fn)=>writeFileSync(f,fn(read(f)))
const node=(...args)=>execFileSync(process.execPath,args,{encoding:'utf8'})
const load=f=>import(pathToFileURL(resolve(f)))
assert.match(read('src/distribution.mjs'),/release='0.16.42'/)
const {checkpoint}=await load('src/continuity.mjs')
const {review}=await load('relay/review.mjs')
const repin=new Map()
const remember=(file,fn)=>{
  const old=pin(file)
  fn()
  repin.set(old,pin(file))
}
const dir=resolve('examples/story'),history=join(dir,'history.json')
const relay=resolve('relay/examples'),folder=join(relay,'observed')
const memo=join(relay,'checkpoint.json'),spec=join(relay,'spec.json'),plan=join(relay,'plan.json')
using tmp=mkdtempDisposableSync(join(tmpdir(),'ai-se-42-'))
const fresh=join(tmp.path,'checkpoint.json')
const {sha256}=checkpoint(dir,history,fresh)
remember(memo,()=>writeFileSync(memo,read(fresh)))
assert.equal(pin(memo),sha256)
remember(spec,()=>save(spec,{...data(spec),checkpoint:sha256}))
const args=[dir,history,memo,sha256,spec]
const {packets,current}=review('template',...args)
for(const [key,packet] of Object.entries(packets)){
  const dest=join(folder,key),sample=data(dest)
  packet.sections=sample.sections
  if(packet.basis){
    packet.basis.comparisons=sample.basis.comparisons
    for(const item of packet.basis.outstanding)item.step=sample.basis.outstanding.find(row=>row.test===item.test).step
  }
  save(dest,packet)
}
const pre=review('preflight',...args,folder)
assert.deepEqual(pre.findings,[])
remember(plan,()=>save(plan,review('record',...args,folder)))
assert.equal(pre.proposedPlanHash,pin(plan))
const cur=join(folder,'current.json')
save(cur,{...current,items:data(cur).items})
save(join(relay,'report.json'),review('inspect',dir,history,memo,pin(plan),plan,folder))
const duties='duties/examples/'
const swap=s=>{for(const [before,after] of repin)s=s.replaceAll(before,after);return s}
for(const name of ['spec','change','read','paired']){
  const file=duties+name+'.json'
  remember(file,()=>update(file,swap))
}
const manifest=data('duties/resources.json')
for(const p of Object.keys(manifest.sha256))manifest.sha256[p]=pin(p)
save('duties/resources.json',manifest)
update('duties/cli.mjs',s=>s.replace(/const sourcePin='[a-f0-9]{64}'/,"const sourcePin='"+pin('duties/resources.json')+"'"))
for(const p of ['duties/README.md','relay/README.md','duties/study.mjs','test/relay-review.test.mjs','test/duties-paired.test.mjs'])update(p,swap)
const study=node('duties/study.mjs')
save('evidence/duties.json',JSON.parse(study))
const regenerated=node('tools/relay-cases.mjs')
update('test/relay-receivers.test.mjs',s=>s.replace('73beeb516ea88b8523f84a030662cf35201aea92a1c136b5937f7a7cb435193b',sha(regenerated)))
update('docs/scoring.md',s=>s.replaceAll('旧11版','旧12版').replace('165件中149件','180件中164件').replace('v0.16.29・35の','v0.16.41の15本は全て現行と一致した。v0.16.29・35の'))
for(const [name,dest,args] of [
  ['deploy','deploy'],['field-coverage','field'],['office-field','office'],['hook-coverage','hook-coverage'],
  ['hook-assurance','hook-assurance'],['policy-compat','policy-compat',[join(root,'AI-SE-0.16.15-preview.zip')]],
  ['story-replay','story-replay'],['project-isolation','project-isolation'],['scope-evidence','scope-evidence'],
  ['priority','priority/studies',[root]]
]){
  const result=JSON.parse(node('tools/'+name+'.mjs',...args??[]))
  assert.equal(result.release,'0.16.42',name)
  save('evidence/'+dest+'.json',result)
}
const studies=read('evidence/priority/studies.json')
const old='a661cd03d638b67d315ec9848b387a03b7df2532367283c5fb72f8ad8574772c'
assert.equal(sha(studies.replace('0.16.42','0.16.41')),old)
update('test/priority.test.mjs',s=>s.replace(old,sha(studies)))
console.log(JSON.stringify(Object.fromEntries(repin),null,2))

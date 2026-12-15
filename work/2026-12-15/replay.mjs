// Run from the repository root with Node 24. Output always goes to a new directory.
import {mkdtempDisposableSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join,basename} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'

assert.equal(process.versions.node.split('.')[0],'24')
const here=fileURLToPath(new URL('.',import.meta.url))
const dest=resolve(process.argv[2])
const zip=resolve('g4/AI-SE-0.16.41-preview.zip')
const sha=x=>createHash('sha256').update(x).digest('hex')
const hash=sha(readFileSync(zip))
assert.equal(hash,'170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f')
using temp=mkdtempDisposableSync(join(tmpdir(),'AI-SE-'))
const cwd=join(temp.path,'candidate')
execFileSync('unzip',['-q',zip,'-d',cwd])
mkdirSync(dest)
const json=p=>JSON.parse(readFileSync(p))
const save=(file,obj)=>writeFileSync(join(dest,file),JSON.stringify(obj,null,2)+'\n',{flag:'wx'})
const run=(...args)=>execFileSync(process.execPath,args,{cwd,encoding:'utf8',timeout:240000,maxBuffer:16*1024*1024,
  env:{...process.env,G2_SITES:temp.path,G2_FAULT:''}})
const saved=json(join(cwd,'evidence/local.json'))
assert.equal(saved.files.length,89)
for(const [file,h] of Object.entries(saved.sha256))assert.equal(sha(readFileSync(join(cwd,file))),h,file)
const args=['--test','--test-reporter='+resolve('g2/reporter.mjs'),...saved.files]
const parse=s=>s.trim().split('\n').map(line=>JSON.parse(line))
const tests=parse(run(...args))
assert.equal(tests.length,521)
assert.ok(tests.every(t=>!t.skip&&!t.todo&&!t.nesting&&t.line>0))
const digest=sha(tests.map((t,i)=>'ok '+(i+1)+' - '+t.name).join('\n'))
assert.equal(saved.trials.length,3)
assert.ok(saved.trials.every(t=>t.testsHash===digest))
// The probe wraps test registration. Only the unwrapped run has the original registration site.
const identity=({line,column,...rest})=>rest
assert.deepEqual(parse(run('--import',resolve('g2/observe.mjs'),...args)).map(identity),tests.map(identity))
for(const file of saved.files){
  const sites=json(join(temp.path,basename(file)+'.json'))
  const group=tests.filter(t=>t.file===file)
  assert.deepEqual(sites.map(s=>s.name),group.map(t=>t.name))
  const src=readFileSync(join(cwd,file),'utf8').split('\n')
  group.forEach((t,i)=>{
    t.checks=sites[i].lines.map(n=>({n,code:src[n-1].trim()}))
    assert.ok(t.checks.length,t.name)
  })
}
save('run.json',{release:'0.16.41',hash,node:process.version,os:process.platform,arch:process.arch,digest,tests})
save('children.json',JSON.parse(run('g2/children.mjs')))
const log=run('g2/mutations.mjs')
writeFileSync(join(dest,'mutations.tap'),log)
console.log('521 regular and observed, child tests and mutations OK')
if(process.argv.includes('--forms'))run(join(here,'forms.mjs'),dest,hash)

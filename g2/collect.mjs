import {mkdtempDisposableSync,cpSync,readFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
assert.equal(process.versions.node.split('.')[0],'24')
using temp = mkdtempDisposableSync(join(tmpdir(),'G2-tests-'))
const cwd = join(temp.path,'ridge')
cpSync('ridge',cwd,{recursive:true})
const saved = JSON.parse(readFileSync(join(cwd,'evidence/local.json')))
const files = readdirSync(join(cwd,'test')).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>'test/'+f)
assert.deepEqual(files,saved.files)
assert.equal(files.length,86)
for (const [file,h] of Object.entries(saved.sha256)) assert.equal(hash(readFileSync(join(cwd,file))),h,file)
const result = spawnSync(process.execPath,['--test','--test-reporter='+resolve('g2/reporter.mjs'),...files],
  {cwd,encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024})
if (result.status !== 0) throw Error(result.error?.message ?? result.stderr)
const tests = result.stdout.trim().split('\n').map(s=>JSON.parse(s))
assert.equal(tests.length,512)
assert.deepEqual([...new Set(tests.map(t=>t.file))].sort(),files)
assert.ok(tests.every(t=>!t.skip && !t.todo && !t.nesting && t.line>0))
const digest = hash(tests.map((t,i)=>'ok '+(i+1)+' - '+t.name).join('\n'))
assert.ok(saved.trials.every(t=>t.testsHash===digest))
const observed=spawnSync(process.execPath,['--import',resolve('g2/observe.mjs'),'--test',
  '--test-reporter='+resolve('g2/reporter.mjs'),...files],
  {cwd,env:{...process.env,G2_SITES:temp.path},encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024})
if (observed.status!==0) throw Error(observed.error?.message ?? observed.stderr)
const identities=s=>s.trim().split('\n').map(row=>{const {file,name,skip,todo,nesting}=JSON.parse(row);return {file,name,skip,todo,nesting}})
assert.deepEqual(identities(observed.stdout),identities(result.stdout))
for(const file of files) {
  const sites=JSON.parse(readFileSync(join(temp.path,file.slice(5)+'.json')))
  const group=tests.filter(t=>t.file===file)
  assert.deepEqual(sites.map(s=>s.name),group.map(t=>t.name))
  group.forEach((t,i)=>t.lines=sites[i].lines)
}
console.log(JSON.stringify({release:saved.release,digest,tests}))

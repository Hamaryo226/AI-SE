import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdtempDisposableSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const zip=fileURLToPath(new URL('../../g4/AI-SE-0.16.41-preview.zip',import.meta.url))
const patch=readFileSync(new URL('tests.patch',import.meta.url))
const base=sha(readFileSync(zip))
assert.equal(base,'170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f')
assert.match(process.version,/^v24\./)
export const files=['contracts','g4-integration','pairs','policy-continuity'].map(name=>'test/'+name+'.test.mjs')
export function candidate(cwd){
  const read=p=>readFileSync(join(cwd,p))
  execFileSync('unzip',['-q',zip,'-d',cwd])
  const saved=JSON.parse(read('evidence/local.json'))
  const paths=Object.keys(saved.sha256)
  assert.equal(paths.length,566)
  for(const p of paths)assert.equal(sha(read(p)),saved.sha256[p],p)
  const before=Object.fromEntries(files.map(p=>[p,read(p).toString()]))
  execFileSync('git',['apply','--no-index','--whitespace=error','-'],{cwd,input:patch})
  const changes=paths.map(file=>({file,from:saved.sha256[file],to:sha(read(file))})).filter(c=>c.from!==c.to)
  assert.deepEqual(changes.map(c=>c.file).sort(),files)
  return {before,meta:{base,patch:sha(patch),changes,environment:[process.platform,process.arch,process.version]}}
}
if(import.meta.main){
  using temp=mkdtempDisposableSync(join(tmpdir(),'ai-se-qa-'))
  const cwd=temp.path
  const {meta}=candidate(cwd)
  const output=execFileSync(process.execPath,['tools/verify.mjs'],{cwd,encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024})
  const report=JSON.parse(output)
  const original=JSON.parse(readFileSync(join(cwd,'evidence/local.json')))
  assert.deepEqual(report.files,original.files)
  assert.deepEqual(report.trials,original.trials)
  for(const c of meta.changes)assert.equal(report.sha256[c.file],c.to)
  console.log(JSON.stringify({...meta,testFiles:report.files.length,trials:report.trials,labLinked:report.labLinked},null,2))
}

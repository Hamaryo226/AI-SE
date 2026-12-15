// Disposable projects only. Check the v41 paths that were not edited in the sealed upgrade rehearsal.
import {mkdtempDisposableSync,readFileSync,writeFileSync,mkdirSync,readdirSync,statSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {candidate,digest} from './candidate.mjs'
using space=mkdtempDisposableSync(join(tmpdir(),'aise-drift-'))
const path=n=>join(space.path,n)
candidate(path('new'))
const prev=join(import.meta.dirname,'../../g4/AI-SE-0.16.41-preview.zip')
execFileSync('unzip',['-q',prev,'-d',path('old')])
const installed=await import(pathToFileURL(path('old/src/distribution.mjs')))
const {deploy,doctor}=await import(pathToFileURL(path('new/src/distribution.mjs')))
const read=p=>JSON.parse(readFileSync(p))
const anchors=read(join(import.meta.dirname,'evidence/archive-reference.json'))
assert.equal(anchors.candidate,digest)
const report=read(path('new/evidence/upgrade-1641.json'))
const hash=b=>createHash('sha256').update(b).digest('hex')
assert.equal(hash(readFileSync(prev)),report.archive)
const summary=[]
for(const [i,{products,paths}] of report.refusedLocalEdits.entries()){
  const root=path('practice '+i)
  mkdirSync(root)
  const at=n=>join(root,n)
  writeFileSync(at('既存原稿.txt'),'既存の本文\r\n')
  const snapshot=()=>Object.fromEntries(readdirSync(root,{recursive:true}).map(k=>{
    const s=statSync(at(k))
    return [k,[s.mode,s.isDirectory()?null:hash(readFileSync(at(k)))]]
  }))
  installed.deploy('install',root,products,true)
  const initial=snapshot()
  const ledger=read(at('.ai-se/state/release.json'))
  const all=Object.keys(ledger.files)
  const reference=anchors.results.find(r=>r.version==='0.16.41').sets[i]
  assert.deepEqual(products,reference.products)
  assert.equal(all.length,reference.paths)
  const targets=all.filter(k=>!paths.includes(k))
  assert.equal(targets.length,reference.notProbed)
  assert.equal(deploy('update',root).changes.length,2)
  function refuse(k,remove){
    const bytes=readFileSync(at(k))
    assert.equal(hash(bytes),ledger.files[k])
    const mode=statSync(at(k)).mode&0o777
    if(remove)unlinkSync(at(k))
    else writeFileSync(at(k),Buffer.concat([bytes,Buffer.from('\r\n# 編集済み\n')]))
    const before=snapshot()
    assert.deepEqual(doctor(root).changed,[k])
    assert.throws(()=>deploy('update',root,undefined,true),/ローカル変更あり/)
    assert.deepEqual(snapshot(),before)
    writeFileSync(at(k),bytes,{mode})
  }
  for(const k of targets)refuse(k,false)
  refuse(targets[0],true)
  assert.deepEqual(snapshot(),initial)
  assert.equal(doctor(root).filesMatch,true)
  assert.equal(deploy('update',root).changes.length,2)
  summary.push({products,total:all.length,prior:paths.length,edited:targets,missing:targets[0],restored:true})
}
const edits=summary.reduce((n,r)=>n+r.edited.length,0)
assert.equal(edits,456)
console.log(JSON.stringify({digest,from:report.archive,edits,missing:summary.length,productRuns:0,summary},null,2))

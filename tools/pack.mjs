// Use only files listed in a previously reviewed manifest. No local configuration.
import {readFileSync,writeFileSync,realpathSync} from 'node:fs'
import {resolve,relative,isAbsolute,sep} from 'node:path'
import {pack,unpack,digest} from '../office/package.mjs'
import {base,release} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import assert from 'node:assert/strict'
const proof='evidence/local.json'
const proofBytes=readFileSync(resolve(base,proof))
const {sha256,release:tested,trials,names,labLinked}=JSON.parse(proofBytes)
assert.equal(tested,release)
assert.equal(labLinked,11)
assert.ok(Array.isArray(names)&&names.length>0&&names.every(n=>typeof n==='string'&&n.trim()&&!/[\r\n]|# (SKIP|TODO)/.test(n)),'試験記録不足')
const testsHash=digest(names.map((name,i)=>'ok '+(i+1)+' - '+name).join('\n'))
assert.ok(Array.isArray(trials)&&trials.length===3&&trials.every((t,i)=>
  t.trial===i+1&&t.passed===names.length&&t.testsHash===testsHash&&
  ['failed','skipped','cancelled','todo'].every(key=>t[key]===0)&&
  Number.isSafeInteger(t.started)&&Number.isSafeInteger(t.finished)&&t.finished>=t.started&&
  t.started>0&&(!i||t.started>=trials[i-1].finished)),'試験記録不足')
const list=read(resolve(base,'tools/sources.json'))
assert.deepEqual(Object.keys(sha256).sort(),list.sort(),'配布対象と試験対象が一致しません')
const items=new Map()
assert.ok(!list.includes(proof)&&list.includes('README.md')&&list.includes('evidence/lab-trace.json'))
for(const key of [...list,proof].sort()){
  assert.match(key,/^(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9_./-]+$/)
  const path=realpathSync(resolve(base,key))
  const rel=relative(realpathSync(base),path)
  assert.ok(!isAbsolute(rel)&&rel.split(sep)[0]!=='..'&&rel.split(sep).join('/')===key)
  const bytes=readFileSync(path)
  assert.equal(digest(bytes),key===proof?digest(proofBytes):sha256[key],'再検証が必要 '+key)
  items.set(key,bytes)
}
const data=pack(items)
assert.deepEqual(unpack(data),items)
const file=process.argv[2]??'AI-SE-'+release+'-preview.zip'
writeFileSync(file,data,{flag:'wx'})
console.log(JSON.stringify({file,sha256:digest(data),count:items.size}))

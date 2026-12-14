// Compare only synthetic policies. No project files or approval records are read.
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {unpack} from '../office/package.mjs'
import {release} from '../src/distribution.mjs'
import {controlBytes,digest,fields,levels,policyHash,resolvePolicy} from '../src/policy.mjs'

const previous='0.16.15'
const archive='804fad74ef6509cf436e3a6375ff5fee7ecefead1e0acbfe801e437b2eb38bcd'
const choices=[
  undefined, {},
  {commands:['pwd','git status'],parallel:'needed'},
  {commands:['pwd','pwd'],parallel:'active'},
  {commands:['git status'],parallel:'off'},
  {classes:['synthetic'],denyTools:['Write','edit']},
  {commands:[],destinations:[],packages:[],classes:[],denyTools:[]},
  {packages:['pkg','pkg2'],destinations:['https://synthetic.invalid'],parallel:'active'}
]

function effective(policy){
  return Object.fromEntries(fields.map(key=>[key,Array.isArray(policy[key])?policy[key].toSorted():policy[key]]))
}

function reordered(layers){
  return Object.fromEntries(Object.entries(layers).reverse().map(([name,layer])=>{
    const entries=Object.entries(layer).reverse().map(([key,value])=>
      [key,Array.isArray(value)?[...value,...value].reverse():value])
    return [name,Object.fromEntries(entries)]
  }))
}

function compare(old){
  assert.deepEqual(levels,['organization','customer','project','sprint'])
  assert.deepEqual(fields,['commands','destinations','classes','packages','denyTools','parallel'])
  const combinations=choices.length**levels.length
  assert.equal(combinations,4096)
  const hashes=new Set()
  let effectiveMatches=0,conflictMatches=0,stableHashes=0
  for(let index=0;index<combinations;index++){
    // One base-eight digit per level. Missing and explicitly empty are distinct.
    const layers={}
    for(const [position,name] of levels.entries()){
      const choice=choices[Math.floor(index/choices.length**position)%choices.length]
      if(choice!==undefined)layers[name]=choice
    }
    const before=old(layers),after=resolvePolicy(layers)
    assert.deepEqual(effective(before),effective(after))
    effectiveMatches++
    assert.deepEqual(before.conflicts.toSorted(),after.conflicts.toSorted())
    conflictMatches++
    const pin=policyHash(after)
    assert.equal(pin,policyHash(resolvePolicy(reordered(layers))))
    stableHashes++
    hashes.add(pin)
  }
  assert.equal(hashes.size,combinations)
  return {release,previous,archive,levels:levels.length,choicesPerLevel:choices.length,
    combinations,effectiveMatches,conflictMatches,stableHashes,distinctHashes:hashes.size}
}

async function run(file){
  const bytes=controlBytes(file,64*1024*1024)
  assert.ok(bytes&&digest(bytes)===archive)
  const source=unpack(bytes).get('src/policy.mjs')
  assert.ok(source?.length)
  const temp=mkdtempDisposableSync(join(tmpdir(),'規約 比較-'))
  try{
    const path=join(temp.path,'policy.mjs')
    writeFileSync(path,source,{flag:'wx',mode:0o600})
    const old=await import(pathToFileURL(path))
    return compare(old.resolvePolicy)
  }finally{temp.remove()}
}

if(import.meta.main){
  if(process.argv.length!==3){
    console.error('node tools/policy-compat.mjs AI-SE-0.16.15-preview.zip')
    process.exitCode=1
  }else try{
    console.log(JSON.stringify(await run(process.argv[2]),null,2))
  }catch{
    console.error('旧版ZIPの指紋、規約の実効値、競合または規約版の照合に失敗しました')
    process.exitCode=1
  }
}

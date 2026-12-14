import fs from 'node:fs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {sha,file} from '../audit/package.mjs'
import {parseJson} from '../src/policy.mjs'
export const root=import.meta.dirname
export const read=k=>new TextDecoder('utf8',{fatal:true}).decode(file(join(root,k)))
export const data=k=>parseJson(read(k))
export function packets(kind,write=false){
  assert.ok(['J','M'].includes(kind))
  const group=[1,2,3].map(n=>{
    const get=k=>read('records/'+n+'/'+k)
    const text=kind==='J'?get('SKILL.md')+'\n\n'+get('note.md'):get('answer.json')
    const hash=sha(text),code=hash.slice(0,12),path='blind/'+kind+'-'+code+'.txt'
    if(write)fs.writeFileSync(join(root,path),text,{flag:'wx',mode:0o600})
    assert.equal(read(path),text)
    return {n,sha:hash,code}
  })
  assert.equal(new Set(group.map(v=>v.code)).size,3)
  return group
}
if(import.meta.main)console.log(packets(process.argv[2],true).map(v=>v.code).sort())

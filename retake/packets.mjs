import fs from 'node:fs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {sha,file} from '../audit/package.mjs'
import {parseJson} from '../src/policy.mjs'
export const root=import.meta.dirname
export const read=k=>new TextDecoder('utf8',{fatal:true}).decode(file(join(root,k)))
export const data=k=>parseJson(read(k))
export const save=(key,content)=>fs.writeFileSync(join(root,key),content,{flag:'wx',mode:0o600})
export function format(body,note){
  const counts={body:[...body].length,note:[...note].length}
  const header=/^---\r?\nname: ai-se-lease-check\r?\ndescription: [^:#\r\n]+\r?\n---\r?\n\s*# \S/.test(body)
  const provenance=/ai-se-skill-factory|0\.16\.\d+|retake\/|試行番号|第2稿/.test((body+note).normalize('NFKC'))
  return {...counts,header,provenance,ok:!!(header&&counts.body<=2500&&counts.note<=1200&&note.trim()&&!provenance)}
}
export function packets(letter,write=false,folder=''){
  assert.ok(['','next/'].includes(folder))
  assert.ok(['J','M'].includes(letter))
  const packets=[1,2,3].map(n=>{
    const get=k=>read(folder+'records/'+n+'/'+k)
    const text=letter==='J'?get('SKILL.md')+'\n\n'+get('note.md'):get('answer.json')
    const hash=sha(text),code=hash.slice(0,12),key=folder+'blind/'+letter+'-'+code+'.txt'
    if(write)save(key,text)
    assert.equal(read(key),text)
    return {n,sha:hash,code}
  })
  assert.equal(new Set(packets.map(p=>p.code)).size,3)
  return packets
}
if(import.meta.main)console.log(packets(process.argv[2],true,process.argv[3]).map(p=>p.code).sort())

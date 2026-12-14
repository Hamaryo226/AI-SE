import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {schedule,sheet} from './study/setup.mjs'
const root=import.meta.dirname
const read=path=>readFileSync(join(root,path),'utf8')
const sha=s=>createHash('sha256').update(s).digest('hex')
export function prepare(){
  const registration=read('registration.sha256')
  assert.equal(sha(registration),'fc77697ee1d1ba71b17718190b439a004bcdd3cbd89c4e7263e4f06eb774443d')
  for(const line of registration.trim().split('\n')){
    const [hash,path]=line.split('  quay/')
    assert.equal(sha(read(path)),hash,path)
  }
  const rows=[]
  for(const [id,[arm,n]] of Object.entries(schedule)){
    const task=read('study/'+id+'.md')
    assert.equal(task,sheet(id))
    const answers=JSON.parse(read('answers/'+id+'.json'))
    const order=[...task.matchAll(/^D\d(?= )/gm)].map(m=>m[0])
    assert.equal(order.length,9)
    assert.deepEqual(Object.keys(answers),order)
    for(const [question,answer] of Object.entries(answers)){
      assert.ok(typeof answer==='string'&&answer.trim())
      rows.push({id,arm,trial:n/3+1,question,answer,rank:sha('港'+id+question)})
    }
  }
  rows.sort((a,b)=>a.rank<b.rank?-1:1)
  return rows.map((r,i)=>({...r,code:'Q'+String(i+1).padStart(2,'0')}))
}
export const anonymize=rows=>rows.map(({code,question,answer})=>({code,question,answer}))
if(import.meta.main)writeFileSync(join(root,'mixed.json'),JSON.stringify(anonymize(prepare()),null,2)+'\n',{flag:'wx'})

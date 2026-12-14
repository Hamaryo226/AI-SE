import * as final from '../final/setup.mjs'
import * as retry from './setup.mjs'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {anonymize} from '../blind.mjs'

const sha=s=>createHash('sha256').update(s).digest('hex')
export function prepareRetry(last=false){
 const {groups,questionSheet}=last?final:retry
 const dir=last?'final':'retry'
 const read=k=>readFileSync(join(import.meta.dirname,'..',dir,k),'utf8')
 const list=read('registration.sha256')
 assert.equal(sha(list),last?'7cedcadd2c1b4afb27689f779abece9f7df3ea55938ff72ce083421f46b16e62':'bf3cf31d203278798effcd123b75f444045e18fab8be4c8bbe96cbf2109846f0')
 for(const line of list.trim().split('\n')){
   const [hash,path]=line.split('  quay/')
   assert.equal(sha(read('../'+path)),hash,path)
 }
 const rows=[]
 for(const [id,n] of Object.entries(groups)){
   const task=read(id+'.md')
   assert.equal(task,questionSheet(id))
   const answers=JSON.parse(read('answers/'+id+'.json'))
   const order=[...task.matchAll(/^[DKE]\d(?= )/gm)].map(m=>m[0])
   assert.deepEqual(Object.keys(answers),order)
   for(const [question,answer] of Object.entries(answers)){
     assert.ok(typeof answer==='string'&&answer.trim())
     rows.push({id,arm:last?'final':'revision',trial:n/3+1,question,answer,rank:sha((last?'明細':'照合')+question+id)})
   }
 }
 assert.equal(rows.length,51)
 return rows.sort((a,b)=>a.rank<b.rank?-1:1).map((r,i)=>({...r,code:(last?'U':'Z')+String(i+1).padStart(2,'0')}))
}
if(import.meta.main){
 const last=process.argv[2]==='final'
 const file=join(import.meta.dirname,last?'../final':'.','mixed.json')
 writeFileSync(file,JSON.stringify(anonymize(prepareRetry(last)),null,2)+'\n',{flag:'wx'})
}

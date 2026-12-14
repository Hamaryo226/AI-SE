import fs from 'node:fs'
import {join} from 'node:path'
const path=k=>join(import.meta.dirname,k)
const read=k=>fs.readFileSync(path(k),'utf8')
export const groups={B:0,W:3,L:6,N:0,P:3,R:6}
export function questionSheet(id){
 const body=read('ai-se-migration.revision/ai-se-migration/SKILL.md').split('## 架空の依頼で追試する')[0].replace(/^0\.16\.\d+ 審査候補.*? ｜ /m,'')
 const part=['B','W','L'].includes(id)?'../study/cases.json':'extra.json'
 const {context,cases}=JSON.parse(read(part)),list=Object.entries(cases),n=groups[id]
 return body+'## 今回の相談\n\n'+context+'\n\n'+[...list.slice(n),...list.slice(0,n)].map(([k,v])=>k+' '+v).join('\n\n')+'\n'
}
if(import.meta.main)for(const id of Object.keys(groups))fs.writeFileSync(path(id+'.md'),questionSheet(id),{flag:'wx'})

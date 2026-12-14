import fs from 'node:fs'
import {join} from 'node:path'
const path=k=>join(import.meta.dirname,k)
const read=k=>fs.readFileSync(path(k),'utf8')
export const groups={X:0,Y:3,F:6,T:0,A:3,G:6}
export function questionSheet(id){
 const body=read('ai-se-migration.revision/ai-se-migration/SKILL.md').split('## 架空の依頼で追試する')[0].replace(/^0\.16\.\d+ 審査候補.*? ｜ /m,'')
 const part=['X','Y','F'].includes(id)?'../study/cases.json':'../retry/extra.json'
 const {context,cases}=JSON.parse(read(part)),list=Object.entries(cases),n=groups[id]
 return body+'## 今回の相談\n\n'+context+'\n\n'+[...list.slice(n),...list.slice(0,n)].map(([k,v])=>k+' '+v).join('\n\n')+'\n'
}
if(import.meta.main)for(const id of Object.keys(groups))fs.writeFileSync(path(id+'.md'),questionSheet(id),{flag:'wx'})

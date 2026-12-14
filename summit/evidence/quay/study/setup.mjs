import fs from 'node:fs'
import {join} from 'node:path'
const root=import.meta.dirname
export const schedule={M:['current',0],H:['proposal',0],J:['proposal',3],C:['current',3],V:['current',6],S:['proposal',6]}
export function sheet(id){
  const [arm,n]=schedule[id]
  const body=fs.readFileSync(join(root,'../inputs',arm+'.md'),'utf8').split('## 架空の依頼で追試する')[0].replace(/^0\.16\.\d+ 審査候補.*? ｜ /m,'')
  const {context,cases}=JSON.parse(fs.readFileSync(join(root,'cases.json')))
  const tasks=Object.entries(cases)
  return body+'## 今回の相談\n\n'+context+'\n\n'+[...tasks.slice(n),...tasks.slice(0,n)].map(([k,v])=>k+' '+v).join('\n\n')+'\n'
}
if(import.meta.main)for(const id of Object.keys(schedule))fs.writeFileSync(join(root,id+'.md'),sheet(id),{flag:'wx'})

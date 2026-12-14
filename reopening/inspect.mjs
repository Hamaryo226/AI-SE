import {resolve,normalize} from 'node:path'
import {realpathSync} from 'node:fs'
import {controlBytes} from '../impact/src/policy.mjs'
import {replay} from './reopen.mjs'

function inspect(args){
  if(args.length<4||args.length>202||args.length%2)throw Error()
  const records=[]
  let total=0
  for(let i=0;i<args.length;i+=2){
    const path=args[i],pin=args[i+1]
    if(!path||/^[\\/]{2}/.test(path)||!path.endsWith('.json')||!/^[a-f0-9]{64}$/.test(pin))throw Error()
    const file=resolve(path)
    if(normalize(realpathSync(file))!==file)throw Error()
    const bytes=controlBytes(file,8*1024*1024)
    if(!bytes||(total+=bytes.length)>32*1024*1024)throw Error()
    records.push({bytes,pin})
  }
  const report=replay(records)
  const latest=report.stages.at(-1)
  if(latest.inventoryHolds.length||latest.rows.some(r=>!r.inspect))process.exitCode=2
  console.log(JSON.stringify(report,null,2))
}
try{inspect(process.argv.slice(2))}
catch{
  console.error('照合できません。台帳と現況の順序、対象、指紋、履歴を確認してください。')
  process.exitCode=1
}

// Local one-step interview. Answers are appended, cannot be corrected after seeing a new request.
import fs from 'node:fs'
import {join} from 'node:path'
import {parseJson,digest} from '../../../src/policy.mjs'
const dir=process.cwd()
const args=process.argv.slice(2)
const file=i=>join(dir,'answer-'+i+'.json')
const prompt=i=>fs.readFileSync(join(dir,i+'.txt'),'utf8')
let step=1
while(fs.existsSync(file(step)))step++
if(step>20)throw Error('完了済み')
if(args.length===0&&step===1)console.log(1,prompt(1))
else {
  const answer=parseJson(args[0])
  if(args.length!==1||answer.turn!==step)throw Error('回答番号を確認')
  const rec={at:new Date().toISOString(),request:digest(prompt(step)),answer}
  fs.writeFileSync(file(step),JSON.stringify(rec)+'\n',{flag:'wx'})
  if(step<20)console.log(step+1,prompt(step+1))
  else console.log('全20回を記録')
}

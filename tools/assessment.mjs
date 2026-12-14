// Run on a protected reviewer workstation. The review directory excludes the assignment key.
import {blind,assessWork,checkCopies} from '../src/assessment.mjs'
const [command,...args]=process.argv.slice(2)
try{
  if(command==='blind'&&args.length===2)console.log(JSON.stringify(blind(...args),null,2))
  else if(command==='check'&&args.length===2)console.log(JSON.stringify(checkCopies(...args),null,2))
  else if(command==='report'&&args.length===4){
    const result=assessWork(...args)
    console.log(JSON.stringify(result,null,2))
    if(result.candidateCritical||result.losses.length||result.duplicateContent)process.exitCode=2
  }else throw Error('node tools/assessment.mjs blind DIR NEW_DIR | check REVIEW_DIR REVIEW_SHA256 | report DIR KEY.json MARKS.json KEY_SHA256')
}catch(e){
  console.error(e.code||e instanceof SyntaxError?'入力・対応表・採点記録または出力先を確認してください':e.message)
  process.exitCode=1
}

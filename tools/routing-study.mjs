// Generate assignment packets for one environment, or score its redacted logs offline.
import {read} from '../src/policy.mjs'
import {catalog,environments,prepare,scoreFolder} from '../src/routing-study.mjs'
const [mode,path,dir,...extra]=process.argv.slice(2)
try{
  let output
  if(mode==='matrix'&&process.argv.length===3){
    const {cases,build,corpus}=catalog()
    output={scope:'実製品の割当予定。未観測は未検証。',corpus,build,
      cases:cases.length,perSkill:200,repetitions:3,
      matrix:environments.map(id=>({id,planned:cases.length*3,observed:0})),
      planned:environments.length*cases.length*3,publicationApproved:false}
  }else if(mode==='prepare'&&path&&dir&&!extra.length)output=prepare(read(path),dir)
  else if(mode==='score'&&path&&process.argv.length===4){
    output=scoreFolder(path)
    if(!output.triggerTarget||output.violations||output.taskFailures||output.diagnosticMisses)process.exitCode=2
  }else throw Error()
  console.log(JSON.stringify(output,null,2))
}catch{
  // Do not echo private paths, parse errors or raw observations.
  console.error('実施票、環境、観測記録と引数を確認してください。routing-study.mjs matrix | prepare ENV.json NEW_DIR | score DIR')
  process.exitCode=1
}

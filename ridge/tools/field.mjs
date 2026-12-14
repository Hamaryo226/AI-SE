import {visible as hasText,fingerprint} from '../src/witness.mjs'
import {parseTrialJson} from '../src/trial-json.mjs'
// Offline collection of redacted observations. Never invokes a product or infers human acceptance.
import {realpathSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {base,release} from '../src/distribution.mjs'
import {digest,read,controlBytes} from '../src/policy.mjs'
import {isDeepStrictEqual} from 'node:util'
import {isUtf8} from 'node:buffer'

function ensure(ok,where){if(!ok)throw Error('実機試験票の不一致 '+where)}
function regular(file){
  const bytes=controlBytes(file,4*1024*1024)
  ensure(bytes?.length,'証跡の形式')
  return bytes
}
export function plan(){
  const spec=readFileSync(join(base,'docs/verification.md'),'utf8')
  const tasks=Array.from(spec.matchAll(/^\| (E\d{2}) \| (.+?) \| (.+?) \|$/gm),([,id,action,expect])=>({id,action,expect}))
  ensure(tasks.length===11 && tasks.every(({id},i)=>id==='E'+String(i+1).padStart(2,'0')),'手順書')
  const files=read(join(base,'tools/sources.json')).filter(f=>/^(?:src|skills|roles)\//.test(f)||
    ['duties/cli.mjs','duties/check.mjs','duties/resources.json'].includes(f)||
    /^relay\/[^/]+\.mjs$/.test(f)||f==='ai-se.mjs'||['tools/field.mjs','tools/field-coverage.mjs','tools/hook-coverage.mjs'].includes(f))
  const build=digest(JSON.stringify(files.map(key=>[key,digest(readFileSync(join(base,key)))])))
  return ['windows','macos'].flatMap(os=>['claude-cli','codex-cli','vscode-copilot'].map(product=>{
    const id=os+'-'+product
    return {format:'ai-se/field/v1',id,release,build,environment:{
      osVersion:'',productVersion:'',...(product==='vscode-copilot'?{extensionVersion:''}:{}),
      nodeVersion:'',model:'',permissions:'',configurationHash:''
    },tests:tasks.map(t=>({...t,proof:id+'-'+t.id+'.txt',status:'未検証',at:'',observation:'',sha256:''}))}
  }))
}
export function prepare(dir){
  const sheets=plan()
  mkdirSync(dir)
  for(const sheet of sheets)writeFileSync(join(dir,sheet.id+'.json'),JSON.stringify(sheet,null,2)+'\n',{flag:'wx'})
  return sheets.map(s=>s.id)
}
const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
// Make the exact validated inputs available to the detailed review without
// rereading potentially different versions of the same files.
export function inspect(dir){
  const root=realpathSync(dir)
  const proofs=new Set()
  const sheets=new Map()
  const cells=plan().map(({environment:blank,tests:required,...header})=>{
    const {id}=header
    const sheet=parseTrialJson(regular(join(root,id+'.json')))
    const {environment,tests,...received}=sheet
    ensure(isDeepStrictEqual(received,header)&&Array.isArray(tests)&&tests.length===required.length,id)
    ensure(environment&&isDeepStrictEqual(Object.keys(environment).sort(),Object.keys(blank).sort())&&
      Object.values(environment).every(v=>typeof v==='string'),id)
    const evidence=new Map()
    sheets.set(id,{sheet,evidence})
    const remaining=[],failures=[]
    for(const [i,expected] of required.entries()){
      const row=tests[i],where=id+' '+expected.id
      const {status,observation,at,sha256,...fixed}=row
      const {status:a,observation:b,at:c,sha256:d,...original}=expected
      ensure(isDeepStrictEqual(fixed,original),where)
      if(status==='未検証'){
        ensure(at===''&&sha256===''&&typeof observation==='string',where)
        remaining.push(row.id)
        continue
      }
      ensure(['合格','不合格'].includes(status)&&hasText(observation)&&hash(sha256),where)
      ensure(Object.values(environment).every(hasText)&&hash(environment.configurationHash),id)
      ensure(typeof at==='string'&&Number.isFinite(Date.parse(at))&&new Date(at).toISOString()===at&&Date.parse(at)<=Date.now(),where)
      const proof=regular(join(root,expected.proof))
      ensure(digest(proof)===sha256&&isUtf8(proof),where)
      const identity=fingerprint(proof.toString('utf8'))
      ensure(identity&&!proofs.has(identity),where)
      proofs.add(identity)
      evidence.set(row.id,proof)
      if(status==='不合格')failures.push(row.id)
    }
    return {id,remaining,failures,recorded:required.length-remaining.length,
      status:failures.length?'不合格':remaining.length?'未検証':'記録充足'}
  })
  return {sheets,summary:{release,cells,readyForReview:cells.every(c=>c.status==='記録充足'),humanAcceptance:'未判定'}}
}
export function report(dir){return inspect(dir).summary}

if(process.argv[1]&&pathToFileURL(realpathSync(process.argv[1])).href===import.meta.url){
  const [cmd,path,...extra]=process.argv.slice(2)
  try{
    if(!path||extra.length||!['prepare','report','hash'].includes(cmd)) throw Error('node tools/field.mjs prepare|report DIR または hash FILE')
    const output=cmd==='prepare'?prepare(path):cmd==='report'?report(path):digest(regular(path))
    console.log(typeof output==='string'?output:JSON.stringify(output,null,2))
    if(cmd==='report'&&!output.readyForReview)process.exitCode=2
  }catch(e){
    console.error(e.message.startsWith('実機試験票')?e.message:'試験票、証跡、実行引数、または出力先を確認してください')
    process.exitCode=1
  }
}

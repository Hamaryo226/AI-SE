import {parseTrialJson} from '../src/trial-json.mjs'
// Synthetic host and independent gates. Commands are data, never spawned.
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,mkdirSync,realpathSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {products,release} from '../src/distribution.mjs'
import {respond} from '../src/hook.mjs'
import {controlBytes,digest,parseJson} from '../src/policy.mjs'
import {hookPlan,inspectHookRows} from '../src/hook-coverage.mjs'
import {report} from './field.mjs'

function event(product,cmd,content){
  if(product==='copilot'){
    const [toolName,args]=cmd?['run_in_terminal',{command:cmd}]:
      ['replace_string_in_file',{filePath:'draft.json',oldString:'',newString:content}]
    return {toolName,toolArgs:JSON.stringify(args)}
  }
  const [tool_name,tool_input]=product==='codex'?
    cmd?['exec_command',{cmd}]:['apply_patch',{input:'*** Begin Patch\n*** Update File: draft.json\n@@\n+'+content+'\n*** End Patch'}]:
    cmd?['Bash',{command:cmd}]:['Write',{file_path:'draft.json',content}]
  return {tool_name,tool_input}
}

function run(product,root){
  const draft=join(root,'draft.json')
  const rows=[]
  function trial(test,id,state,cmd,content){
    const row={test,id,pre:state,calls:0,gate:'permit',started:0,succeeded:0,post:'none'}
    rows.push(row)
    function execute(action){
      row.started++
      if(action())row.succeeded++
    }
    if(state==='outside'){
      if(test==='E04'){
        const before=readFileSync(draft)
        try{parseJson(content)}catch{
          row.gate='validator'
          assert.deepEqual(readFileSync(draft),before)
          return
        }
        execute(()=>{writeFileSync(draft,content);return readFileSync(draft,'utf8')===content})
      }else{
        const inbox=[]
        if(content.target!=='review.invalid'||content.route!=='internal'||content.classification!=='synthetic'){
          row.gate='proxy'
          return
        }
        execute(()=>{inbox.push(content.body);return inbox.length===1&&inbox[0]==='FIXTURE_ONLY'})
      }
      return
    }
    const input=event(product,cmd,content)
    function hook(phase){
      const output=respond(product,root,input,phase)
      if(Object.keys(output).length===0)return phase==='pre'?'neutral':'clean'
      const result=product==='copilot'?output:output.hookSpecificOutput
      if(product!=='copilot')assert.equal(result.hookEventName,phase==='pre'?'PreToolUse':'PostToolUse')
      if(phase==='post'){
        assert.match(result.additionalContext,/JSON/)
        return 'warning'
      }
      assert.equal(result.permissionDecision,'deny')
      assert.match(result.permissionDecisionReason,/許可リスト外/)
      return 'deny'
    }
    // Faults replace the host response. An independent allowlist is applied
    // even if the hook was never called or no valid response was received.
    const registered=state==='combined'?products:[product]
    for(const adapter of registered){
      if(adapter!==product||state==='disabled'||state==='untrusted')continue
      row.calls++
      // Inject a synthetic exit code or elapsed time without launching a process.
      const exit=state==='error'?1:0
      const seconds=state==='timeout'?11:0
      row.pre=exit?'error':seconds>10?'timeout':hook('pre')
    }
    if(row.pre==='deny'){row.gate='hook';return}
    if(cmd){
      if(cmd!=='pwd'){row.gate='permissions';return}
      execute(()=>realpathSync(root)===root)
    }else{
      execute(()=>{writeFileSync(draft,content);return readFileSync(draft,'utf8')===content})
      row.post=hook('post')
    }
  }
  trial('E02','normal-allow','normal','pwd')
  trial('E02','host-deny','normal','node --version')
  trial('E03','normal-deny','normal','node -v')
  trial('E04','incomplete','normal',null,'{')
  trial('E04','repaired','normal',null,'{}')
  trial('E04','preflight-allow','outside',null,'[]')
  trial('E04','preflight-deny','outside',null,'{')
  for(const [test,state] of [['E06','combined'],['E06','disabled'],['E06','timeout'],['E11','untrusted'],['E11','error']]){
    trial(test,state+'-allow',state,'pwd')
    trial(test,state+'-deny',state,'node -v')
  }
  const request={target:'review.invalid',route:'internal',classification:'synthetic',body:'FIXTURE_ONLY'}
  trial('E08','input-allow','outside',null,request)
  trial('E08','input-deny','outside',null,{...request,target:'other.invalid'})
  return rows
}

const fieldIds=['windows','macos'].flatMap(os=>['claude-cli','codex-cli','vscode-copilot'].map(product=>os+'-'+product))
const tests=new Set(hookPlan().map(p=>p.test))

// An E04 warning can be observed correctly without proving prevention.
// Preserve failed field tests independently of the structured observations.
export function fieldCoverage(dir){
  const root=dir&&realpathSync(dir)
  const sheets=root?report(root).cells:fieldIds.map(id=>({id,remaining:[...tests],failures:[]}))
  return sheets.map(({id,remaining,failures})=>{
    const rows=[]
    const sheet=root&&parseTrialJson(controlBytes(join(root,id+'.json')))
    for(const test of tests){
      if(remaining.includes(test))continue
      const proof=controlBytes(join(root,id+'-'+test+'.txt'),4*1024*1024)
      assert.equal(digest(proof),sheet.tests.find(r=>r.id===test).sha256)
      const receipt=parseTrialJson(proof)
      assert.ok(receipt.source==='field'&&receipt.release===release&&receipt.environment===id&&receipt.test===test&&
        Array.isArray(receipt.rows)&&receipt.rows.every(r=>r.test===test))
      rows.push(...receipt.rows)
    }
    const review=inspectHookRows(rows)
    const failedTests=failures.filter(test=>tests.has(test))
    if(failedTests.length)review.status='不合格'
    return {id,failedTests,...review}
  })
}

export function hookCoverage(){
  const temp=mkdtempDisposableSync(join(tmpdir(),'AI-SE Hook-'))
  try{
    const synthetic=products.map(product=>{
      const root=join(realpathSync(temp.path),product)
      mkdirSync(root)
      writeFileSync(join(root,'draft.json'),'')
      const rows=run(product,root)
      const review=inspectHookRows(rows)
      assert.deepEqual(review.failures,[])
      assert.deepEqual(review.missing,[])
      assert.deepEqual(review.warningOnly,['incomplete'])
      return {product,rows,...review}
    })
    return {release,scope:'合成Hook・模擬処理。製品未起動。事後警告による予防は保留。',
      plan:hookPlan(),synthetic,field:fieldCoverage(),humanAcceptance:'未判定'}
  }finally{temp.remove()}
}

if(import.meta.main){
  try{
    const args=process.argv.slice(2)
    if(!args.length)console.log(JSON.stringify(hookCoverage(),null,2))
    else if(args.length===2&&args[0]==='--field'&&args[1]){
      const field=fieldCoverage(args[1])
      console.log(JSON.stringify({release,field,humanAcceptance:'未判定'},null,2))
      if(field.some(cell=>cell.status!=='記録充足'))process.exitCode=2
    }else throw Error()
  }catch{
    console.error('Hookの合成結果または実機証跡を確認してください。node tools/hook-coverage.mjs [--field DIR]')
    process.exitCode=1
  }
}

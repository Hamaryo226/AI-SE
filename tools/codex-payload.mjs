// Local transport check only. Run in a disposable profile without external endpoints or credentials.
import fs from 'node:fs'
import {createServer} from 'node:http'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {deploy,release,base,standalone} from '../src/distribution.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {inspectCodex} from '../src/codex.mjs'
import {lifecycle,observeRoles} from './codex-lifecycle.mjs'
const portable=process.argv[2]==='standalone'
const stages=process.argv[2]==='lifecycle'||portable
assert.ok(process.argv.length===2||stages&&process.argv.length===(portable?3:4))
async function sendLocal(request){
  const start=performance.now()
  const child=spawn('codex',['exec','--json','--ephemeral','--skip-git-repo-check','--sandbox','read-only','--model','gpt-5.4',request],
    {cwd:root,env,stdio:['ignore','pipe','ignore'],timeout:25000})
  let out=''
  child.stdout.on('data',buf=>out+=buf)
  const [status]=await once(child,'close')
  current.localMs=Math.round(performance.now()-start)
  assert.ok(status===0&&out.includes('local-finished')&&current.calls===(stages?2:1),JSON.stringify(current))
}
const temp=fs.mkdtempDisposableSync(join(tmpdir(),'AI-SE 検査-'))
const dir=fs.realpathSync(temp.path),root=join(dir,'demo'),profile=join(dir,'home')
const env={PATH:process.env.PATH,HOME:profile,USERPROFILE:profile,CODEX_HOME:profile,NO_PROXY:'127.0.0.1',
  SHELL:'/bin/sh',LANG:'en_US.UTF-8',TEMP:dir,TMP:dir,TMPDIR:dir,SystemRoot:process.env.SystemRoot}
const result={release,os:process.platform,arch:process.arch,node:process.version,scope:'実CLIからローカル固定応答先への入力。モデル推論・自然発動・費用の測定は含まない。',
  tokens:null,cost:null,trials:[]}
let current,titles
const server=createServer(async(req,res)=>{
  try{
    assert.ok(current&&req.method==='POST'&&req.url.endsWith('/responses'))
    const parts=[]
    for await(const part of req)parts.push(part)
    const buf=Buffer.concat(parts)
    const bodyIn=JSON.parse(buf)
    const {input}=bodyIn
    if(stages)current.exposure=observeRoles(bodyIn)
    const text=JSON.stringify(input)
    current.loaded=Object.keys(titles).filter(k=>text.includes(titles[k]))
    current.inputBytes=Buffer.byteLength(text)
    current.requestBytes=buf.length
    current.calls++
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'})
    const body={id:'resp_local',object:'response'}
    const item=stages&&current.calls===1?
      {id:'ts_local',type:'tool_search_call',execution:'client',call_id:'ts_spawn',arguments:{query:'spawn_agent'},status:'completed'}:
      {id:'msg_local',type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:'local-finished',annotations:[]}]}
    let seq=0
    function send(type,value){res.write('event: '+type+'\ndata: '+JSON.stringify({type,sequence_number:seq++,...value})+'\n\n')}
    send('response.created',{response:{...body,status:'in_progress'}})
    send('response.output_item.added',{output_index:0,item:{...item,status:'in_progress'}})
    send('response.output_item.done',{output_index:0,item})
    send('response.completed',{response:{...body,status:'completed',output:[item]}})
    res.end()
  }catch{res.writeHead(400).end()}
})
try{
  fs.mkdirSync(profile)
  fs.mkdirSync(join(root,'.git'),{recursive:true})
  result.client=execFileSync('codex',['--version'],{env,cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  fs.writeFileSync(join(profile,'config.toml'),[
    'model_provider = "fixture"','check_for_update_on_startup = false','approval_policy = "never"',
    '[analytics]','enabled = false','[model_providers.fixture]','name = "AI-SE local test"',
    'base_url = "http://127.0.0.1:'+server.address().port+'/v1"','wire_api = "responses"','requires_openai_auth = false',
    'request_max_retries = 0','stream_max_retries = 0','[projects.'+JSON.stringify(root)+']','trust_level = "trusted"'
  ].join('\n'))
  if(portable){
    titles=Object.fromEntries(fs.readdirSync(join(base,'skills')).sort().map(name=>
      [name,fs.readFileSync(join(base,'skills',name,'SKILL.md'),'utf8').match(/^# .+$/m)[0]]))
    for(const selection of [['--agents=ai-se-reviewer'],['--skills=ai-se-impact'],[]]){
      await standalone([root,'--product=codex',...selection,'--apply'])
      const report=await inspectCodex(root,env)
      assert.equal(report.skillErrors+report.hookErrors+report.hooks.length,0)
      if(!selection.length)assert.ok(report.complete)
      else assert.deepEqual(report.skills,selection[0].startsWith('--skills')?['ai-se-impact']:[])
      current={selection,skills:report.skills,calls:0}
      await sendLocal(report.skills.map(name=>'$'+name).join(' ')+' 架空の確認。操作や通信は行わずに終了。')
      assert.deepEqual(current.loaded,report.skills)
      assert.equal(current.exposure.paired,selection.length?1:24)
      if(selection.length)assert.deepEqual(current.exposure.roleNames,['ai_se_reviewer'])
      result.trials.push(current)
      current=null
    }
  }else if(stages){
    titles={}
    result.lifecycle=await lifecycle(temp,root,env,process.argv[3],async()=>{
      current={calls:0}
      await sendLocal('架空の確認。操作や通信は行わずに終了。')
      const {exposure}=current
      current=null
      return exposure
    })
  }else{
    deploy('install',root,['codex'],true)
    const installed=join(root,'.agents','skills')
    const names=fs.readdirSync(installed).sort()
    assert.equal(names.length,15)
    const factory='ai-se-skill-factory'
    const guide=join(base,'evidence/factory-v8',factory)
    for(const mode of ['distributed','review']){
      if(mode==='review'){
        fs.cpSync(guide,join(installed,factory),{recursive:true})
        assert.equal(inspectSkill(join(installed,factory)).bundleHash,inspectSkill(guide).bundleHash)
      }
      const expected={}
      titles={}
      for(const name of names){
        const text=fs.readFileSync(join(installed,name,'SKILL.md'),'utf8')
        titles[name]=text.match(/^# .+$/m)[0]
        expected[name]=text.split('\n')[2].slice('description: '.length)
      }
      result[mode]={bundle:inspectSkill(join(installed,factory)).bundleHash}
      for(let n=1;n<=3;n++){
        const report=await inspectCodex(root,env,expected)
        assert.ok(report.discoveryOk)
        result[mode].hooks=report.hooks
        for(const selection of mode==='review'?[[factory]]:[[],...names.map(k=>[k]),names]){
          current={mode,n,selection,calls:0}
          const request=selection.map(s=>'$'+s).join(' ')+' 架空の確認。操作や通信は行わずに終了。'
          await sendLocal(request)
          assert.deepEqual(current.loaded,selection)
          result.trials.push(current)
          current=null
        }
      }
    }
  }
  console.log(JSON.stringify(result,null,2))
}finally{
  server.closeAllConnections()
  server.close()
  temp.remove()
}

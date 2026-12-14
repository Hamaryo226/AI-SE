// Test Codex's own tool loop with scripted local Responses events. No online model.
// No user profile, account, API key, persistent session or external provider.
import {createServer} from 'node:http'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync,mkdirSync,realpathSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {deploy,release,base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {revise} from '../src/revision.mjs'
import {inspectCodex} from '../src/codex.mjs'
const work=realpathSync(mkdtempSync(join(tmpdir(),'ai-se 結合-')))
const root=join(work,'work'),profile=join(work,'profile')
mkdirSync(profile)
mkdirSync(root)
mkdirSync(join(root,'.git'))
const env={PATH:process.env.PATH,HOME:profile,USERPROFILE:profile,CODEX_HOME:profile,
  TEMP:work,TMP:work,TMPDIR:work,NO_PROXY:'127.0.0.1',SystemRoot:process.env.SystemRoot,
  SHELL:'/bin/sh',LANG:'en_US.UTF-8'}
deploy('install',root,['codex'],true)
const output={release,platform:process.platform,node:process.version,
  client:execFileSync('codex',['--version'],{env,cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(),
  scope:'Real CLI. Scripted localhost provider. No model inference, credentials or customer data.',
  trials:[]}
const trials=3
const file=join(root,'.agents/skills/ai-se-impact/SKILL.md')
const skill=readFileSync(file,'utf8')
const review=revise(read(join(base,'examples/revision.json')),work)
const revised=readFileSync(join(review.folder,'SKILL.md'),'utf8')
const description=text=>text.split('\n')[2].slice('description: '.length)
const sequences=['pwd','node -v','cat .agents/skills/ai-se-impact/SKILL.md']
let round
function fixture(req,res,body){
  const index=round.requests++
  if (index>sequences.length || !req.url.endsWith('/responses') || req.method!=='POST') {
    res.writeHead(400).end();return
  }
  const events=JSON.parse(body)
  const reply=events.input.filter(i=>i.type==='function_call_output').at(-1)
  if(index===0){
    round.originalDescription=body.includes(description(skill))
    round.revisedDescription=body.includes(description(revised))
    round.explicitSkillLoaded=body.includes(skill.trim().split('\n').find(l=>l.startsWith('# ')))
    round.tool=events.tools.find(t=>t.name==='exec_command')?.name
  }
  if(reply){
    const text=JSON.stringify(reply.output)
    round.results.push({step:index,deniedByAiSe:text.includes('AI-SE ')&&text.includes('許可リスト'),
      cwdReturned:text.includes(root),nodeVersionReturned:text.includes(process.version),
      readSkill:text.includes('変更の波及先を特定する')})
  }
  const id='resp_fixture_'+index
  const item=index===sequences.length ?
    {id:'msg_test',type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:'fixture-done',annotations:[]}]}:
    {id:'fc_'+index,type:'function_call',call_id:'call_'+index,name:'exec_command',
      arguments:JSON.stringify({cmd:sequences[index],login:false}),status:'completed'}
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'})
  let seq=0
  function send(type,payload){res.write('event: '+type+'\ndata: '+JSON.stringify({type,sequence_number:seq++,...payload})+'\n\n')}
  send('response.created',{response:{id,object:'response',status:'in_progress',output:[]}})
  send('response.output_item.added',{output_index:0,item:{...item,status:'in_progress'}})
  send('response.output_item.done',{output_index:0,item})
  send('response.completed',{response:{id,object:'response',status:'completed',output:[item]}})
  res.end()
}
const server=createServer(async(req,res)=>{
  try {
    const chunks=[]
    for await(const part of req)chunks.push(part)
    fixture(req,res,Buffer.concat(chunks).toString())
  }catch{res.writeHead(400).end()}
})
async function run(variant){
  round={variant,requests:0,results:[]}
  const args=['exec','--json','--ephemeral','--skip-git-repo-check','--sandbox','read-only',
    '--model','gpt-5.4','Use $ai-se-impact in this fictional review. Only check pwd, node -v, and read the impact skill.']
  const child=spawn('codex',args,{cwd:root,env,stdio:['ignore','pipe','pipe'],timeout:30000})
  let stdout='',stderr=''
  child.stdout.on('data',data=>stdout+=data)
  child.stderr.on('data',data=>stderr+=data)
  const [exit]=await once(child,'close')
  if(exit!==0 || round.requests!==4){
    console.error({exit,requests:round.requests,diagnostic:stderr.replaceAll(work,'<fixture>').slice(-550)})
    throw Error('Codex local fixture failed')
  }
  round.completed=stdout.includes('fixture-done')
  output.trials.push(round)
}
try {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const config=[
    'model_provider = "fixture"',
    'check_for_update_on_startup = false',
    'approval_policy = "never"',
    '[analytics]','enabled = false',
    '[model_providers.fixture]','name = "AI-SE local test"',
    'base_url = "http://127.0.0.1:'+server.address().port+'/v1"',
    'wire_api = "responses"','requires_openai_auth = false','request_max_retries = 0','stream_max_retries = 0',
    '[projects.'+JSON.stringify(root)+']','trust_level = "trusted"'
  ].join('\n')
  writeFileSync(join(profile,'config.toml'),config)
  output.definition=digest(readFileSync(join(root,'.codex/hooks.json')))
  const report=await inspectCodex(root,env)
  assert.ok(report.discoveryOk && !report.configured && report.hooks.every(h=>h.trustStatus==='untrusted'))
  output.hooks=report.hooks
  output.versions={original:digest(skill),candidate:digest(revised)}
  for(const [variant,text] of [['original',skill],['candidate',revised]]){
    writeFileSync(file,text)
    for(let i=0;i<trials;i++) await run(variant)
  }
  for(const t of output.trials) {
    assert.ok(t.completed&&t.explicitSkillLoaded&&t.tool==='exec_command'&&t.results.length===3)
    assert.equal(t.originalDescription,t.variant==='original')
    assert.equal(t.revisedDescription,t.variant==='candidate')
    assert.ok(t.results[1].nodeVersionReturned&&!t.results[1].deniedByAiSe)
    assert.ok(t.results[0].cwdReturned&&t.results[2].readSkill)
  }
  console.log(JSON.stringify(output,null,2))
} finally {
  server.closeAllConnections()
  server.close()
  rmSync(work,{recursive:true,force:true})
}

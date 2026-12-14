import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {realpathSync,readFileSync} from 'node:fs'
import {join,resolve,isAbsolute} from 'node:path'
import {base,release,doctor,deploy} from './distribution.mjs'
import {parseJson,read} from './policy.mjs'

const samePath=(path,wanted)=>typeof path==='string'&&isAbsolute(path)&&resolve(path)===wanted

// Compare the live list against the descriptions in this reviewed package.
function namesInPackage(){
  return Object.keys(read(join(base,'src/payload.json')))
    .filter(key=>/^skills\/ai-se-[a-z0-9-]+\/SKILL\.md$/.test(key)).map(key=>key.split('/')[1])
}
function descriptions(){
  return Object.fromEntries(namesInPackage().map(name=>{
    const source=readFileSync(join(base,'skills',name,'SKILL.md'),'utf8')
    const header=source.match(/^---\r?\nname: ([a-z0-9-]+)\r?\ndescription: (.+)\r?\n---\r?\n/)
    if(!header||header[1]!==name)throw Error('スキル説明を確認できません')
    return [name,header[2].startsWith('"')?JSON.parse(header[2]):header[2]]
  }))
}

// Refuse to start discovery for a stale or locally changed installation.
function mismatch(root,state){
  if(state.deploymentLocked)return '配布ロック中'
  if(!state.products?.includes('codex'))return 'Codex版が未導入です'
  if(!state.filesMatch)return '配置または規約が不一致です'
  if(state.version!==release)return '診断対象と配布版が異なります'
  if(deploy('update',root,undefined,false).changes.length)return '同じ版の配布内容が異なります'
}

export async function doctorCodex(dir,inspect=inspectCodex){
  const root=realpathSync(dir)
  let state=doctor(root)
  const report=codex=>({...state,codex:{...codex,decision:'hold',prevention:'unverified'},
    warnings:[...state.warnings,'設定確認だけでは実行前阻止は未検証です。管理者立ち会いの実機で許可・禁止の両経路を再確認してください。']})
  const skip=reason=>report({configured:false,reason})
  const reason=mismatch(root,state)
  if(reason)return skip(reason)
  let result
  try {result=await inspect(root,process.env,descriptions())}
  catch {return skip('一覧の取得または照合に失敗しました。製品と対象設定を確認してください')}
  state=doctor(root)
  const changed=mismatch(root,state)
  if(changed)return skip(changed)
  return report(result)
}

export async function inspectCodex(dir,env=process.env,expected,launch=spawn){
  const root=realpathSync(dir)
  const child=launch('codex',['app-server','--stdio'],{cwd:root,env,stdio:['pipe','pipe','ignore']})
  const done=once(child,'close').catch(()=>null)
  child.stdin.on('error',()=>{})
  let expired=false
  const timer=setTimeout(()=>{expired=true;child.kill('SIGKILL')},15000)
  const send=(id,method,params)=>child.stdin.write(JSON.stringify({id,method,params})+'\n')
  const replies=new Map()
  try {
    send(1,'initialize',{clientInfo:{name:'ai_se_test',title:'AI-SE',version:release},capabilities:{experimentalApi:true}})
    for await(const line of createInterface({input:child.stdout})) {
      const msg=parseJson(line)
      if(msg.error)throw Error('app-server '+msg.error.code+' method '+msg.id)
      if(msg.id===undefined)continue
      if(![1,2,3].includes(msg.id)||replies.has(msg.id)||!msg.result||
          (msg.id!==1&&!replies.has(1)))throw Error('一覧応答不正')
      replies.set(msg.id,msg.result)
      if(msg.id===1) {
        send(undefined,'initialized',{})
        send(2,'skills/list',{cwds:[root],forceReload:true})
        send(3,'hooks/list',{cwds:[root]})
      }
      // Finish input, then check all remaining output for contradictory replies.
      if(replies.size===3)child.stdin.end()
    }
  } finally {child.kill();await done;clearTimeout(timer)}
  if(expired)throw Error('一覧取得が時間切れです')
  return discovery(root,replies.get(2),replies.get(3),expected)
}

export function discovery(root,skillList,hookList,expected){
  function single(list,key){
    const data=list?.data
    if(!Array.isArray(data)||data.length!==1||!samePath(data[0]?.cwd,root)||
       !Array.isArray(data[0][key])||!Array.isArray(data[0].errors))throw Error('対象の一覧を確認できません')
    return data[0]
  }
  const skills=single(skillList,'skills'),hooks=single(hookList,'hooks')
  const result={...skillReport(root,skills.skills,expected),...hookReport(root,hooks.hooks),
    skillErrors:skills.errors.length,hookErrors:hooks.errors.length}
  result.discoveryOk=result.skillErrors===0&&result.hookErrors===0&&result.complete&&result.hookDefinitionsMatch
  result.configured=result.discoveryOk&&result.hooks.every(h=>h.enabled===true&&['trusted','managed'].includes(h.trustStatus))
  return result
}

export function skillReport(root,entries,expected) {
  // Do not count a same-named skill from another profile.
  const names=(expected?Object.keys(expected):namesInPackage()).sort()
  const visible=entries.filter(s=>s.enabled!==false&&names.includes(s.name))
  const skills=visible.filter(s=>s.enabled===true&&samePath(s.path,join(root,'.agents','skills',s.name,'SKILL.md'))&&
    (!expected||expected[s.name]===s.description))
    .map(s=>s.name).sort()
  return {skills,complete:names.length>0&&visible.length===names.length && JSON.stringify(skills)===JSON.stringify(names)}
}
export function hookReport(root,entries) {
  const relevant=entries.filter(h=>h.command?.replaceAll('\\','/').includes('.ai-se/runtime/hook.mjs'))
  const hooks=relevant.map(({eventName,enabled,trustStatus})=>({
    eventName:['preToolUse','postToolUse'].includes(eventName)?eventName:'unknown',
    enabled:typeof enabled==='boolean'?enabled:null,
    trustStatus:['trusted','managed','untrusted'].includes(trustStatus)?trustStatus:'unknown'
  }))
  const hookDefinitionsMatch=relevant.length===2 && ['pre','post'].every(phase=>relevant.some(
    h=>h.eventName===phase+'ToolUse'&&h.command==='node .ai-se/runtime/hook.mjs codex '+phase&&
      samePath(h.sourcePath,join(root,'.codex','hooks.json'))))
  return {hooks,hookDefinitionsMatch}
}

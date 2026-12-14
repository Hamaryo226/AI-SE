import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {realpathSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {base,release} from './distribution.mjs'

export async function inspectCodex(dir,env=process.env,expected){
  const root=realpathSync(dir)
  const child=spawn('codex',['app-server','--stdio'],{cwd:root,env,stdio:['pipe','pipe','ignore']})
  const done=once(child,'close').catch(()=>null)
  child.stdin.on('error',()=>{})
  const timer=setTimeout(()=>child.kill(),15000)
  const send=(id,method,params)=>child.stdin.write(JSON.stringify({id,method,params})+'\n')
  const result={}
  try {
    send(1,'initialize',{clientInfo:{name:'ai_se_test',title:'AI-SE',version:release},capabilities:{experimentalApi:true}})
    for await(const line of createInterface({input:child.stdout})) {
      const msg=JSON.parse(line)
      if(msg.error)throw Error('app-server '+msg.error.code+' method '+msg.id)
      if(msg.id===1) {
        send(undefined,'initialized',{})
        send(2,'skills/list',{cwds:[root],forceReload:true})
        send(3,'hooks/list',{cwds:[root]})
      }
      if(msg.id===2) {
        const entry=msg.result.data[0]
        Object.assign(result,skillReport(root,entry.skills,expected))
        result.skillErrors=entry.errors.length
      }
      if(msg.id===3) {
        const entry=msg.result.data[0]
        Object.assign(result,hookReport(root,entry.hooks))
        result.hookErrors=entry.errors.length
      }
      if(result.skills&&result.hooks)break
    }
  } finally {clearTimeout(timer);child.kill();await done}
  if(!result.skills||!result.hooks)throw Error('一覧取得失敗')
  result.discoveryOk=result.skillErrors===0&&result.hookErrors===0&&result.complete&&result.hookDefinitionsMatch
  result.configured=result.discoveryOk&&result.hooks.every(h=>h.enabled&&['trusted','managed'].includes(h.trustStatus))
  return result
}

export function skillReport(root,entries,expected) {
  // Do not count a same-named skill from another profile.
  const names=(expected?Object.keys(expected):readdirSync(join(base,'skills'))).sort()
  const visible=entries.filter(s=>s.enabled&&names.includes(s.name))
  const skills=visible.filter(s=>typeof s.path==='string'&&resolve(s.path)===join(root,'.agents','skills',s.name,'SKILL.md')&&
    (!expected||expected[s.name]===s.description))
    .map(s=>s.name).sort()
  return {skills,complete:visible.length===names.length && JSON.stringify(skills)===JSON.stringify(names)}
}
export function hookReport(root,entries) {
  const relevant=entries.filter(h=>h.command?.includes('.ai-se/runtime/hook.mjs'))
  const hooks=relevant.map(({eventName,enabled,trustStatus})=>({eventName,enabled,trustStatus}))
  const hookDefinitionsMatch=relevant.length===2 && ['pre','post'].every(phase=>relevant.some(
    h=>h.eventName===phase+'ToolUse'&&h.command==='node .ai-se/runtime/hook.mjs codex '+phase&&
      typeof h.sourcePath==='string'&&resolve(h.sourcePath)===join(root,'.codex','hooks.json')))
  return {hooks,hookDefinitionsMatch}
}

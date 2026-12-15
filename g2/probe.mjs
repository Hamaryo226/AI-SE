import register from 'node:test'
import strict from 'node:assert/strict'
import {AsyncLocalStorage} from 'node:async_hooks'
import {getCallSites} from 'node:util'
import {writeFileSync} from 'node:fs'
import {basename,join} from 'node:path'
const active=new AsyncLocalStorage()
const sites=[]
export function test(...args) {
  const body=args.pop()
  const lines=new Set()
  sites.push({name:args[0],lines})
  return register(...args,function(t){return active.run(lines,()=>body.call(this,t))})
}
function mark(){
  const lines=active.getStore()
  if(!lines) return
  const frame=getCallSites(8).find(s=>s.scriptName.endsWith('.test.mjs'))
  if(frame) lines.add(frame.lineNumber)
}
export const assert=new Proxy(strict,{
  apply(fn,self,args){mark();return Reflect.apply(fn,self,args)},
  get(fn,key){
    const method=fn[key]
    if(key==='AssertionError'||typeof method!=='function') return method
    return (...args)=>{mark();return Reflect.apply(method,fn,args)}
  }
})
process.on('exit',()=>writeFileSync(join(process.env.G2_SITES,basename(process.argv[1])+'.json'),
  JSON.stringify(sites.map(({name,lines})=>({name,lines:[...lines].sort((a,b)=>a-b)})))))

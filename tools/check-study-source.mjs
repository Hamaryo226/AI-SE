// Optional. With an existing approved local copy, verify both P inputs without installing it.
import {readFileSync} from 'node:fs'
import {fingerprint} from './guide-check.mjs'
import {digest,read} from '../src/policy.mjs'
const fixture=path=>new URL('../evidence/factory-v7/'+path,import.meta.url)
export function checkSource(source){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(source).replaceAll('\r\n','\n')
  const initial=fingerprint(text)
  const prefix=text.slice(0,text.indexOf('### Package and Present'))
  const combined=digest(prefix+'\n## 作成指針への補足\n\n'+readFileSync(fixture('feedback/p/overlay.md'),'utf8'))
  const originalMatches=initial.prefixSHA256===read(fixture('locked.json')).guides.p
  const revisedMatches=combined===read(fixture('frozen.json')).feedback.p.combined
  return {originalMatches,revisedMatches}
}
if(import.meta.main){
  try{
    if(process.argv.length!==3)throw Error()
    const result=checkSource(readFileSync(process.argv[2]))
    if(!result.originalMatches||!result.revisedMatches)process.exitCode=2
    console.log(JSON.stringify(result,null,2))
  }catch{
    console.error('既存の skill-creator/SKILL.md を1件指定してください')
    process.exitCode=1
  }
}

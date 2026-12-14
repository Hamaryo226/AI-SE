// Compare already available Markdown locally. Never execute source instructions or fetch a plugin.
import {readFileSync} from 'node:fs'
import {digest} from '../src/policy.mjs'
const marker='### Package and Present'
export function fingerprint(text){
  const end=text.indexOf(marker)
  if(!text.startsWith('---\nname: skill-creator\n')||end<0||text.lastIndexOf(marker)!==end)
    throw Error('対象の作成手順を特定できません')
  const body=text.slice(0,end)
  const normalized=body.replace(/\s/gu,'')
  return {prefixSHA256:digest(body),normalizedSHA256:digest(normalized),normalizedLength:normalized.length}
}
if(import.meta.main){
  try{
    if(process.argv.length!==3)throw Error()
    const bytes=readFileSync(process.argv[2])
    const info=fingerprint(new TextDecoder('utf-8',{fatal:true}).decode(bytes).replaceAll('\r\n','\n'))
    const same=info.normalizedSHA256==='c54bb3f18ba5bf6404fc86ef00f99e19917c2edabf1708b0662f42e1cf53decd'
    console.log(JSON.stringify({sourceSHA256:digest(bytes),...info,sameNormalizedText:same},null,2))
    if(!same)process.exitCode=2
  }catch{console.error('対象の skill-creator/SKILL.md を1件指定してください');process.exitCode=1}
}

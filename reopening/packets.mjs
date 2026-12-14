import {join} from 'node:path'
import {skillFiles} from '../impact/src/skill-review.mjs'
import fs from 'node:fs'
export function packet(version){
  const prefix=version==='old'?'../impact/skills':'../continuation/followup/ai-se-impact.revision'
  const files=skillFiles(join(import.meta.dirname,prefix,'ai-se-impact'))
  const text=[...files].map(([name,bytes])=>'## '+name+'\n\n'+bytes.toString()
    .replace(/^0\.16\.(19|21) 審査候補。/m,'審査候補。')).join('\n')
  const handover=fs.readFileSync(join(import.meta.dirname,'../impact/skills/ai-se-handover/SKILL.md'),'utf8')
  return text+'\n## ai-se-handover/SKILL.md\n\n'+handover
}

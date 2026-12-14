// Discovery only. Isolated fixture with no inherited account, no model and no trusted hook.
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {base,deploy,release} from '../src/distribution.mjs'
import {digest} from '../src/policy.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {inspectCodex} from '../src/codex.mjs'
import assert from 'node:assert/strict'
const factory='ai-se-skill-factory'
const comparison=process.argv[2]==='--comparison'
const variants=comparison?[
  ['ac1','skills'],
  ['se1','evidence/factory-v5/recheck/ai-se-skill-factory.revision'],
  ['im1','evidence/factory-v6/ai-se-skill-factory.revision']
]:[
  ['original','skills'],
  ['previous','evidence/factory/ai-se-skill-factory.revision'],
  ['candidate','evidence/factory-v5/ai-se-skill-factory.revision'],
  ['recheck','evidence/factory-v5/recheck/ai-se-skill-factory.revision']
]
const results=[]
for(const [variant,source] of variants){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'審査用 検出-'))
  try{
    const dir=fs.realpathSync(temp.path)
    const root=join(dir,'sample'),home=join(dir,'profile')
    fs.mkdirSync(home)
    fs.mkdirSync(join(root,'.git'),{recursive:true})
    const env={PATH:process.env.PATH,HOME:home,CODEX_HOME:home,USERPROFILE:home,
      SystemRoot:process.env.SystemRoot,TMP:dir,TEMP:dir,TMPDIR:dir}
    const version=execFileSync('codex',['--version'],{env,cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
    fs.writeFileSync(join(home,'config.toml'),'[projects.'+JSON.stringify(root)+']\ntrust_level = "trusted"\n')
    deploy('install',root,['codex'],true)
    const library=join(root,'.agents/skills')
    const sources=[join(base,source,factory)]
    if(comparison)sources.push(join(base,'evidence/factory-v6',variant,'ai-se-return-check'))
    if(variant==='candidate')sources.push(join(base,'evidence/factory-v5/c1/ai-se-reservation-audit'))
    if(variant==='recheck')sources.push(join(base,'evidence/factory-v5/d1/ai-se-reservation-audit'),
      join(base,'evidence/returns/r1/ai-se-return-check'))
    const checks=[]
    for(const src of sources){
      const skill=inspectSkill(src)
      assert.ok(skill.staticChecksPassed)
      const target=join(library,skill.name)
      if(skill.name===factory)fs.rmSync(target,{recursive:true})
      fs.cpSync(src,target,{recursive:true})
      assert.equal(inspectSkill(target).bundleHash,skill.bundleHash)
      checks.push({name:skill.name,bundleHash:skill.bundleHash})
    }
    const expected={}
    for(const name of fs.readdirSync(library).sort()){
      const line=fs.readFileSync(join(library,name,'SKILL.md'),'utf8').split(/\r?\n/)[2].slice('description: '.length)
      expected[name]=line.startsWith('"')?JSON.parse(line):line
    }
    const trials=[]
    for(let i=0;i<3;i++){
      const result=await inspectCodex(root,env,expected)
      assert.ok(result.discoveryOk,variant+' '+JSON.stringify(result))
      trials.push({descriptions:result.skills.length,errors:result.skillErrors,hooks:result.hooks})
    }
    results.push({variant,version,checks,expectedHash:digest(JSON.stringify(expected)),trials})
  }finally{temp.remove()}
}
console.log(JSON.stringify({release,node:process.version,os:process.platform,at:new Date().toISOString(),
  scope:'一時環境で名称・説明・取得元を照合。本文の版はディスク上の検査のみ。発動・強制・承認を含まない。',results},null,2))

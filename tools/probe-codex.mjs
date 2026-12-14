// Discovery only. No thread, model request, credential or user's Codex profile.
import * as fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir, release as kernel } from 'node:os'
import { execFileSync } from 'node:child_process'
import { inspectCodex } from '../src/codex.mjs'
import { deploy, release } from '../src/distribution.mjs'
import { digest } from '../src/policy.mjs'

const dir=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'ai-se 互換-')))
const root=join(dir,'project')
const home=join(dir,'profile')
const env={PATH:process.env.PATH,HOME:home,CODEX_HOME:home,USERPROFILE:home,
  SystemRoot:process.env.SystemRoot,TEMP:dir,TMP:dir,TMPDIR:dir}
fs.mkdirSync(home)
fs.mkdirSync(root)
fs.mkdirSync(join(root,'.git'))
const output={release,at:new Date().toISOString(),node:process.version,os:process.platform,
  kernel:kernel(),arch:process.arch,scope:'Codex app-server discovery only',trials:[]}

try {
  output.version=execFileSync('codex',['--version'],{env,cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
  // Trust is scoped to this empty temporary fixture. Do not trust any hook hash.
  fs.writeFileSync(join(home,'config.toml'),'[projects.'+JSON.stringify(root)+']\ntrust_level = "trusted"\n')
  deploy('install',root,['codex'],true)
  output.hookDefinition=digest(fs.readFileSync(join(root,'.codex/hooks.json')))
  output.hookRuntime=digest(fs.readFileSync(join(root,'.ai-se/runtime/hook.mjs')))
  output.policyRuntime=digest(fs.readFileSync(join(root,'.ai-se/runtime/policy.mjs')))
  for(let i=0;i<3;i++)output.trials.push(await inspectCodex(root,env))
  output.discovered=output.trials.every(r=>r.discoveryOk)
  console.log(JSON.stringify(output,null,2))
  if(!output.discovered)process.exitCode=1
} finally {fs.rmSync(dir,{recursive:true,force:true})}

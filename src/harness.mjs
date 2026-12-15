// Project data is never evaluated as a command. The only executable adapter is
// an explicit, policy-approved Node test run. Other runners supply CI evidence.
import {lstatSync,realpathSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {controlBytes,digest,loadPolicy,parseJson} from './policy.mjs'

export const levels=Object.freeze(['unit','integration','api','e2e','security','concurrency',
  'performance','recovery','accessibility','migration','regression','acceptance'])
const controls=['assets','trustBoundary','authorization','validation','dataProtection',
  'dependencies','invariants','atomicity','observability','rollback']
const format='ai-se/quality/v1'
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(s)
const detail=s=>typeof s==='string'&&s.trim().length>=4&&!/^(?:todo|tbd|未記入|未定|要記入|n\/a)$/i.test(s.trim())
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
function requireThat(ok,message){if(!ok)throw Error(message)}
function fields(o,names,label){
  requireThat(object(o)&&Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k)),label+' の項目を確認してください')
}
function unique(a,valid,label){
  requireThat(Array.isArray(a)&&a.length>0&&a.every(valid)&&new Set(a).size===a.length,label+' の欠落・重複・形式を確認してください')
}
const list=keys=>Object.fromEntries(keys.map(key=>[key,'']))
export function template(){
  return {format,project:'',revision:'',controls:list(controls),requirements:[{id:'',expected:''}],
    sources:[],tests:[],coverage:{lines:98,branches:95,functions:95},
    plan:Object.fromEntries(levels.map(level=>[level,[{id:'',requirement:'',expected:''}]]))}
}
function safePath(path){
  return typeof path==='string'&&path.length<=512&&path.split('/').every(part=>
    /^[\p{L}\p{N}_][\p{L}\p{N}_. -]*$/u.test(part)&&!/[. ]$/.test(part)&&!/[.](pem|key|pfx)$/i.test(part))
}
function coverage(value){
  fields(value,['lines','branches','functions'],'coverage')
  for(const n of Object.values(value))requireThat(Number.isFinite(n)&&n>0&&n<=100,'網羅率は0超100以下で指定してください')
}
export function validate(q){
  fields(q,Object.keys(template()),'quality.json')
  requireThat(q.format===format&&id(q.project)&&id(q.revision),'案件と変更版を指定してください')
  fields(q.controls,controls,'controls')
  for(const name of controls)requireThat(detail(q.controls[name]),'対策未記入 '+name)
  unique(q.sources,safePath,'sources')
  unique(q.tests,safePath,'tests')
  unique([...q.sources,...q.tests].map(p=>p.normalize().toLowerCase()),()=>true,'対象パス')
  coverage(q.coverage)
  requireThat(Array.isArray(q.requirements),'要件一覧が必要です')
  const requirements=q.requirements.map(r=>{
    fields(r,['id','expected'],'要件')
    requireThat(detail(r.expected),'受入条件未記入')
    return r.id
  })
  unique(requirements,id,'要件ID')
  fields(q.plan,levels,'plan')
  const cases=[]
  for(const level of levels){
    const rows=q.plan[level]
    requireThat(Array.isArray(rows)&&rows.length,'試験不足 '+level)
    for(const row of rows){
      fields(row,['id','requirement','expected'],level)
      requireThat(requirements.includes(row.requirement)&&detail(row.expected),'要件または期待値不正 '+level)
      cases.push({...row,level})
    }
  }
  unique(cases.map(c=>c.id),id,'試験ID')
  for(const req of requirements)requireThat(q.plan.acceptance.some(c=>c.requirement===req),'受入試験不足 '+req)
  return cases
}
function config(root){
  const dir=join(root,'.ai-se')
  const stat=lstatSync(dir,{throwIfNoEntry:false})
  requireThat(!stat||stat.isDirectory(),'管理領域を確認してください')
  return join(dir,'quality.json')
}
export function preflight(root){
  const bytes=controlBytes(config(root),512*1024)
  requireThat(bytes,'quality init と設計の記入が必要です')
  const plan=parseJson(bytes)
  const cases=validate(plan)
  const policy=loadPolicy(root)
  requireThat(!policy.conflicts.length,'規約の競合を解消してください')
  return {plan,cases,policy,planHash:digest(bytes)}
}
function snapshot(root){
  const {plan,cases,policy,planHash}=preflight(root)
  const hashes=Object.create(null)
  for(const path of [...plan.sources,...plan.tests]){
    let file=root
    for(const part of path.split('/')){
      file=join(file,part)
      requireThat(!lstatSync(file).isSymbolicLink(),'リンクは対象外です')
    }
    const data=controlBytes(file)
    requireThat(data?.length,'空の対象ファイルがあります')
    hashes[path]=digest(data)
  }
  // Bind the input bytes across both supported policy implementations.
  const configuration=['organization','customer','project','sprint'].map(name=>{
    const bytes=controlBytes(join(root,'.ai-se','policies',name+'.json'))
    return bytes?digest(bytes):null
  })
  const runtime=join(root,'.ai-se','runtime')
  const stat=lstatSync(runtime,{throwIfNoEntry:false})
  requireThat(!stat||stat.isDirectory(),'実行環境を確認してください')
  const installed=['policy','hook','base-hook','harness'].map(name=>{
    const bytes=controlBytes(join(runtime,name+'.mjs'))
    return bytes?digest(bytes):null
  })
  const fingerprint=digest(JSON.stringify([format,planHash,configuration,installed,hashes]))
  return {plan,cases,policy,fingerprint}
}
export function judge(state,result){
  const {plan,cases,fingerprint}=state
  fields(result,['fingerprint','environment','coverage','results'],'試験結果')
  requireThat(result.fingerprint===fingerprint&&detail(result.environment),'対象版または環境が一致しません')
  coverage(result.coverage)
  for(const [name,min] of Object.entries(plan.coverage))
    requireThat(result.coverage[name]>=min,'網羅率不足 '+name)
  requireThat(Array.isArray(result.results)&&result.results.length===cases.length,'必須試験数不一致')
  const required=new Set(cases.map(c=>c.id))
  for(const row of result.results){
    fields(row,['id','status','evidence'],'試験明細')
    requireThat(required.delete(row.id)&&row.status==='pass'&&typeof row.evidence==='string'&&/^[0-9a-f]{64}$/.test(row.evidence),'失敗・未実施・証跡不足・重複または未定義の試験があります')
  }
  return {fingerprint,passed:cases.length,coverage:result.coverage,readyForReview:true,accepted:false}
}
function nodeArgs(plan){
  const args=['--test','--test-reporter=tap','--experimental-test-coverage',
    ...plan.sources.map(path=>'--test-coverage-include='+path),...plan.tests]
  return [...plan.sources,...plan.tests].every(p=>/^[a-zA-Z0-9_./-]+\.[cm]?js$/.test(p))?args:null
}
function runNode(root){
  const {plan,policy,cases,fingerprint}=snapshot(root)
  const args=nodeArgs(plan)
  requireThat(args,'Node用のソースと試験を指定してください')
  const command='node '+args.join(' ')
  requireThat(policy.commands.includes(command),'組織の実行許可リストに一致しません')
  const r=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',timeout:2*60*60*1000,maxBuffer:32*1024*1024,
    env:{...process.env,NODE_TEST_CONTEXT:undefined,NODE_OPTIONS:'',NO_COLOR:'1'}})
  requireThat(r.status===0,'試験が失敗または中断しました')
  const lines=r.stdout.split(/\r?\n/)
  const values=key=>lines.filter(l=>l.startsWith('# '+key+' ')).map(l=>l.slice(key.length+3))
  for(const key of ['fail','skipped','cancelled','todo','tests','pass']){
    const scores=values(key)
    requireThat(scores.length===1&&scores[0]===String(['pass','tests'].includes(key)?cases.length:0),'試験件数または状態不一致 '+key)
  }
  const evidence=digest(r.stdout)
  const results=lines.filter(line=>/^ok \d+ - /.test(line)).map(line=>({
    id:line.replace(/^ok \d+ - /,'').split(' ')[0],status:'pass',evidence}))
  const rows=lines.filter(l=>/^# all files\s*\|/.test(l))
  requireThat(rows.length===1,'網羅率を取得できません')
  const [linesPct,branches,functions]=rows[0].split('|').slice(1,4).map(Number)
  const measured=new Set(),parents=[]
  for(const line of lines.slice(lines.indexOf('# start of coverage report')+1,lines.indexOf(rows[0]))){
    const match=/^# ( *)([A-Za-z0-9_.-]+) +\| *([0-9.]*) *\|/.exec(line)
    if(!match)continue
    parents.length=match[1].length
    parents.push(match[2])
    if(match[3])measured.add(parents.join('/'))
  }
  for(const path of plan.sources)requireThat(measured.has(path),'計測対象の不足')
  const result={fingerprint,environment:process.platform+' '+process.version,
    coverage:{lines:linesPct,branches,functions},results}
  return {adapter:'node',...judge(snapshot(root),result),result}
}
export function quality([op,dir,flag]){
  requireThat(dir,'案件ディレクトリが必要です')
  const root=realpathSync(dir)
  requireThat(lstatSync(root).isDirectory(),'案件ディレクトリを確認してください')
  if(op==='init'&&(!flag||flag==='--apply')){
    const path=config(root)
    requireThat(!lstatSync(path,{throwIfNoEntry:false}),'既存の品質計画を保持しました')
    if(flag){
      mkdirSync(join(root,'.ai-se'),{recursive:true,mode:0o700})
      writeFileSync(config(root),JSON.stringify(template(),null,2)+'\n',{flag:'wx',mode:0o600})
    }
    return {path,created:!!flag,ready:false}
  }
  if(op==='verify'&&flag){
    const bytes=controlBytes(resolve(flag),8*1024*1024)
    requireThat(bytes,'結果ファイルが必要です')
    const result=parseJson(bytes)
    const decision=judge(snapshot(root),result)
    const evidence=join(root,'.ai-se','evidence')
    requireThat(lstatSync(evidence,{throwIfNoEntry:false})?.isDirectory(),'証跡ディレクトリが必要です')
    for(const hash of new Set(result.results.map(row=>row.evidence))){
      const log=controlBytes(join(evidence,hash+'.log'))
      requireThat(log?.length&&digest(log)===hash,'証跡の欠落または内容不一致')
    }
    return {adapter:'reported',reportHash:digest(bytes),...decision}
  }
  requireThat(!flag,'余分な引数です')
  if(op==='run')return runNode(root)
  requireThat(['preflight','snapshot'].includes(op),'quality の操作を確認してください')
  const state=op==='preflight'?preflight(root):snapshot(root)
  const args=nodeArgs(state.plan)
  return {nodeCommand:args?'node '+args.join(' '):null,project:state.plan.project,revision:state.plan.revision,levels:levels.length,
    cases:state.cases.map(c=>c.id),planHash:state.planHash,fingerprint:state.fingerprint}
}
export function invoke(args){
  requireThat(args.length===2||args.length===3,'quality init|preflight|snapshot|run|verify DIR [--apply|REPORT.json]')
  return quality(args)
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(invoke(process.argv.slice(2)),null,2))}
  catch(e){console.error(e instanceof SyntaxError?'品質計画または試験結果のJSON形式不正':e.message);process.exitCode=1}
}

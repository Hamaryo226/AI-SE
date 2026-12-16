// Project data is never evaluated as a command. The only executable adapter is
// an explicit, policy-approved Node test run. Other runners supply CI evidence.
import {lstatSync,realpathSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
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
    /^[\p{L}\p{N}_][\p{L}\p{N}_. -]*$/u.test(part)&&!/[. ]$/.test(part)&&!/[.](pem|key|pfx)$/i.test(part)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part))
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
  const paths=[...q.sources,...q.tests].map(p=>p.normalize().toLowerCase())
  unique(paths,()=>true,'対象パス')
  const files=new Set(paths)
  for(const path of paths){
    for(let i=path.indexOf('/');i>=0;i=path.indexOf('/',i+1))
      requireThat(!files.has(path.slice(0,i)),'対象パスが別ファイルの親になっています')
  }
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
      const keys=['id','requirement','expected']
      if(object(row)&&Object.hasOwn(row,'measurement')){
        keys.push('measurement')
        const m=row.measurement
        fields(m,['condition','basis','kind','oracle'],level)
        requireThat(detail(m.condition)&&detail(m.basis)&&['synthetic','measured'].includes(m.kind),'観測計画不正 '+level)
        checkMetrics(level,m.oracle)
      }
      fields(row,keys,level)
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
  const floorBytes=controlBytes(join(root,'.ai-se','coverage-floor.json'),4096)
  const floor=floorBytes?parseJson(floorBytes):null
  if(floorBytes){
    coverage(floor)
    for(const [key,min] of Object.entries(floor))
      requireThat(plan.coverage[key]>=min,'組織下限未満 '+key)
  }
  for(const path of [...plan.sources,...plan.tests]){
    let file=root
    for(const part of path.split('/')){
      file=join(file,part)
      const stat=lstatSync(file,{throwIfNoEntry:false})
      if(!stat)break
      requireThat(file===join(root,path)?stat.isFile()&&stat.nlink===1:stat.isDirectory(),'リンクまたは対象パス不正')
    }
  }
  return {plan,cases,policy,planHash:digest(bytes),floor,floorHash:floorBytes?digest(floorBytes):null}
}
export function inScope(plan,paths){
  const allowed=new Set([...plan.sources,...plan.tests])
  return paths.length>0&&paths.every(path=>allowed.has(path))
}
function snapshot(root){
  const {plan,cases,policy,planHash,floor,floorHash}=preflight(root)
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
  if(floorHash)configuration.push(floorHash)
  const runtime=join(root,'.ai-se','runtime')
  const stat=lstatSync(runtime,{throwIfNoEntry:false})
  requireThat(!stat||stat.isDirectory(),'実行環境を確認してください')
  const installed=['policy','hook','base-hook','harness'].map(name=>{
    const bytes=controlBytes(join(runtime,name+'.mjs'))
    return bytes?digest(bytes):null
  })
  const fingerprint=digest(JSON.stringify([format,planHash,configuration,installed,hashes]))
  return {plan,cases,policy,fingerprint,planHash,hashes,floor}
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
  return {fingerprint,passed:cases.length,coverage:result.coverage,readyForReview:false,accepted:false}
}
function nodeArgs(plan){
  const args=['--test','--test-reporter=tap','--experimental-test-coverage',
    ...plan.sources.map(path=>'--test-coverage-include='+path),...plan.tests]
  return [...plan.sources,...plan.tests].every(p=>/^[a-zA-Z0-9_./-]+\.[cm]?js$/.test(p))?args:null
}
// Only bounded metrics and enumerated labels cross the TAP boundary.
const count=n=>Number.isSafeInteger(n)&&n>=0
const positive=n=>count(n)&&n>0
const flag=x=>typeof x==='boolean'
const time=x=>Number.isFinite(x)&&x>0
const screen={device:x=>['desktop','mobile','tablet'].includes(x),
  engine:x=>['webkit','chromium','gecko','native'].includes(x)}
const metrics={
  unit:{checks:positive,mismatches:count},
  integration:{entries:count,audits:count},
  api:{status:n=>count(n)&&n>=100&&n<=599},
  e2e:{...screen,reloadConfirmed:flag},
  security:{hidden:flag,denied:flag},
  concurrency:{attempts:n=>positive(n)&&n>=2,successes:count,commits:count},
  performance:{size:positive,requests:positive,parallel:positive,durationMs:time,
    p95Ms:time,failureRate:n=>Number.isFinite(n)&&n>=0&&n<=1},
  recovery:{checkpoint:x=>['write','audit','commit','restart'].includes(x),
    restored:a=>Array.isArray(a)&&a.length<=1024&&a.every(count)},
  accessibility:{...screen,keyboard:flag,focus:flag},
  migration:{compared:positive,mismatches:count},
  regression:{replays:positive,added:count},
  acceptance:{completed:flag,duplicateRejected:flag}
}
function checkMetrics(level,value){
  const schema=metrics[level]
  fields(value,Object.keys(schema),'観測項目 '+level)
  for(const [key,valid] of Object.entries(schema))
    requireThat(valid(value[key]),'観測値不正 '+level+'.'+key)
  if(level==='unit'||level==='migration')requireThat(value.mismatches<=(value.checks??value.compared),'不一致件数不正')
  if(level==='concurrency')requireThat(value.successes<=value.attempts&&value.commits<=value.attempts,'競合件数不正')
  if(level==='performance')requireThat(value.parallel<=value.requests,'並列度不正')
}
// Capture is supplied by the measuring adapter, never inferred from the plan.
// Retain only small non-identifying traces. These are checks of consistency,
// not authentication of the producer or proof of independent test design.
const sensors={
  unit:'assertions',integration:'readback',api:'response',e2e:'ui',
  security:'access',concurrency:'transactions',performance:'timings',
  recovery:'restore',accessibility:'assistive',migration:'comparison',
  regression:'replay',acceptance:'workflow'
}
function checkCapture(level,observed,capture){
  if(capture===null)return
  requireThat(observed!==null&&object(capture),'観測値なしの実行記録')
  if(capture.kind==='synthetic'){
    fields(capture,['kind'],'合成種別')
    return
  }
  fields(capture,['kind','sensor','samples'],'実測記録')
  requireThat(capture.kind==='measured'&&capture.sensor===sensors[level],'区分と実行記録の不一致')
  const a=capture.samples
  requireThat(Array.isArray(a)&&a.length>0&&a.length<=100000,'試料数不正')
  const check=ok=>requireThat(ok,'試料と観測値の不一致 '+level)
  const o=observed
  switch(level){
    case 'unit':
    case 'migration':
      check(a.every(flag)&&a.length===(o.checks??o.compared)&&a.filter(x=>!x).length===o.mismatches)
      break
    case 'performance': {
      check(a.length===o.requests&&a.every(x=>Array.isArray(x)&&x.length===2&&time(x[0])&&x[0]<=o.durationMs&&flag(x[1])))
      const sorted=a.map(x=>x[0]).sort((x,y)=>x-y)
      check(sorted[Math.ceil(0.95*a.length)-1]===o.p95Ms&&a.filter(x=>!x[1]).length/a.length===o.failureRate)
      break
    }
    case 'concurrency':
      check(a.length===o.attempts&&a.every(x=>Array.isArray(x)&&x.length===2&&x.every(flag)))
      check(a.filter(x=>x[0]).length===o.successes&&a.filter(x=>x[1]).length===o.commits)
      break
    case 'accessibility':
    case 'e2e': {
      const [os,osMajor,engineMajor,...actions]=a
      check(['macos','ios','windows','android','linux'].includes(os)&&positive(osMajor)&&positive(engineMajor))
      check(level==='e2e'?actions.length===1&&actions[0]===o.reloadConfirmed:
        actions.length===2&&actions[0]===o.keyboard&&actions[1]===o.focus)
      break
    }
    case 'integration':
      check(a.length===2&&a.every(x=>Array.isArray(x)&&x.every(count)))
      check(a[0].length===o.entries&&a[1].length===o.audits)
      break
    case 'api': check(a.length===1&&a[0]===o.status);break
    case 'security': check(a.length===2&&a[0]===o.hidden&&a[1]===o.denied);break
    case 'recovery': check(a[0]===o.checkpoint&&JSON.stringify(a.slice(1))===JSON.stringify(o.restored));break
    case 'regression': check(a.length===o.replays+1&&a.every(count)&&a.at(-1)-a[0]===o.added);break
    case 'acceptance': check(a.length===2&&a[0]===o.completed&&a[1]===o.duplicateRejected);break
    default: throw Error('観測区分不正')
  }
}
function observationTable(state,proof,hash){
  const byId=new Map(proof.records.map(r=>[r.id,r]))
  return state.cases.map(({id,level,requirement,expected,measurement:m})=>{
    const {observed,capture=null}=byId.get(id)
    checkCapture(level,observed,capture)
    let verdict='unmeasured'
    if(observed!==null){
      requireThat(m,'未計画の観測 '+id)
      checkMetrics(level,observed)
      const matches=Object.entries(m.oracle).every(([key,value])=>{
        if(level==='performance'){
          if(key==='durationMs')return observed[key]>=value
          if(['p95Ms','failureRate'].includes(key))return observed[key]<=value
        }
        return JSON.stringify(observed[key])===JSON.stringify(value)
      })
      if(!matches)verdict='mismatch'
      else if(m.kind==='synthetic'||capture?.kind==='synthetic')verdict='synthetic'
      else verdict=capture?.kind==='measured'?'measured':'unsubstantiated'
    }
    return {requirement,level,id,condition:m?.condition??null,expected,oracle:m?.oracle??null,
      observed,basis:m?.basis??null,plannedKind:m?.kind??null,kind:capture?.kind??null,
      sensor:capture?.sensor??null,origin:proof.origin,evidence:hash,verdict}
  })
}
function tapRecords(lines,cases){
  const structured=cases.some(c=>c.measurement)
  const records=[]
  let current
  for(const line of lines){
    const match=/^ok \d+ - ([^ ]+)/.exec(line)
    if(match){
      current={id:match[1],status:'pass',observed:null,capture:null}
      records.push(current)
    }else if(line.startsWith('# AISE ')&&structured){
      const data=parseJson(line.slice(7))
      fields(data,object(data)&&Object.hasOwn(data,'capture')?['id','observed','capture']:['id','observed'],'AISE')
      requireThat(current&&data.id===current.id&&current.observed===null&&object(data.observed),'観測ID不一致または重複')
      current.observed=data.observed
      current.capture=data.capture??null
    }
  }
  return records
}
const legacyProof='ai-se/observations/v2'
const proofFormat='ai-se/observations/v3'
const hashValue=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
function validateExecution(state,execution){
  fields(execution,['id','started','finished','files','commandHash'],'実行情報')
  const {id,started,finished,files,commandHash}=execution
  requireThat(typeof id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id),'実行ID不正')
  requireThat(positive(started)&&positive(finished)&&finished>=started,'実行時刻不正')
  requireThat(Array.isArray(files)&&files.length===state.plan.sources.length&&
    state.plan.sources.every(path=>files.includes(path)),'計測対象の不足')
  requireThat(hashValue(commandHash),'実行コマンドの指紋不正')
}
// Transient edits can leave identical bytes at the end. Keep file identities
// local to the execution so that a copied bundle can still be verified.
function runStamp(root,plan){
  const paths=['.ai-se/quality.json','.ai-se/coverage-floor.json',
    ...['organization','customer','project','sprint'].map(k=>'.ai-se/policies/'+k+'.json'),
    ...['policy','base-hook','hook','harness'].map(k=>'.ai-se/runtime/'+k+'.mjs'),
    ...plan.sources,...plan.tests]
  return paths.map(path=>{
    const stat=lstatSync(join(root,path),{bigint:true,throwIfNoEntry:false})
    return stat?[stat.dev,stat.ino,stat.ctimeNs,stat.mtimeNs,stat.size].join(':'):'-'
  }).join('|')
}
function context({plan,planHash,hashes,fingerprint}){
  return {project:plan.project,revision:plan.revision,planHash,hashes,fingerprint}
}
function assessProof(state,proof,hash){
  const modern=proof.format===proofFormat
  const keys=['format','origin','context','environment','coverage','records']
  if(modern)keys.push('execution')
  fields(proof,keys,'観測記録')
  requireThat((modern||proof.format===legacyProof)&&['node','reported'].includes(proof.origin),'実行種別不正')
  requireThat(JSON.stringify(proof.context)===JSON.stringify(context(state)),'対象版または計画の不一致')
  if(modern){
    validateExecution(state,proof.execution)
    if(proof.origin==='node'){
      const args=nodeArgs(state.plan)
      const command=args&&'node '+args.join(' ')
      requireThat(command&&state.policy.commands.includes(command)&&digest(command)===proof.execution.commandHash,'実行許可またはコマンド不一致')
    }
  }
  requireThat(Array.isArray(proof.records),'試験明細が必要です')
  const results=proof.records.map(row=>{
    fields(row,modern?['id','status','observed','capture']:['id','status','observed'],'観測明細')
    return {id:row.id,status:row.status,evidence:hash}
  })
  const result={fingerprint:state.fingerprint,environment:proof.environment,coverage:proof.coverage,results}
  const decision=judge(state,result)
  const table=observationTable(state,proof,hash)
  const planned=new Set(table.map(row=>row.requirement+'/'+row.level))
  const gaps=state.plan.requirements.map(({id})=>({
    requirement:id,missing:levels.filter(level=>!planned.has(id+'/'+level))
  })).filter(row=>row.missing.length)
  const captures=new Map(proof.records.map(row=>[row.id,row.capture]))
  const groups=new Map()
  for(const row of table){
    if(row.verdict!=='measured'||!captures.get(row.id))continue
    const key=digest(JSON.stringify([row.level,row.condition.trim().normalize(),
      row.basis.trim().normalize(),captures.get(row.id).samples]))
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(row.id)
  }
  const duplicates=[...groups.values()].filter(ids=>ids.length>1)
  const counts=Object.fromEntries(['measured','synthetic','unmeasured','unsubstantiated','mismatch']
    .map(key=>[key,table.filter(row=>row.verdict===key).length]))
  return {...decision,result,origin:proof.origin,evidenceHash:hash,table,gaps,counts,duplicates,
    reviewRequired:['観測元と実施環境','試験の独立性・改名・期待値の妥当性'],
    execution:proof.execution??null,environment:proof.environment,
    readyForReview:duplicates.length===0&&gaps.length===0&&table.every(row=>row.verdict==='measured')}
}
function newDirectory(output){
  const path=resolve(output)
  requireThat(realpathSync(dirname(path))===dirname(path),'出力先の親を確認してください')
  requireThat(!lstatSync(path,{throwIfNoEntry:false}),'EEXIST 既存の出力先は使用できません')
  return path
}
function saveProof(output,bytes,hash,manifest){
  const path=newDirectory(output)
  mkdirSync(path,{mode:0o700})
  const put=(name,data)=>writeFileSync(join(path,name),data,{flag:'wx',mode:0o600})
  put(hash+'.json',bytes)
  // Publish the manifest last. Partial writes are never a valid report.
  put('report.json',manifest)
}
function verifyProof(root,path,report){
  fields(report,['format','origin','evidence'],'証跡目録')
  const hash=report.evidence
  requireThat(typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash),'証跡ID不正')
  const bytes=controlBytes(join(dirname(resolve(path)),hash+'.json'),8*1024*1024)
  requireThat(bytes&&digest(bytes)===hash,'証跡の欠落または内容不一致')
  const proof=parseJson(bytes)
  requireThat(proof.format===report.format&&proof.origin===report.origin,'申告種別不一致')
  return assessProof(snapshot(root),proof,hash)
}
function runNode(root,output){
  const state=snapshot(root)
  const {plan,policy,cases}=state
  const args=nodeArgs(plan)
  requireThat(args,'Node用のソースと試験を指定してください')
  const command='node '+args.join(' ')
  requireThat(policy.commands.includes(command),'組織の実行許可リストに一致しません')
  if(output)newDirectory(output)
  const stamp=runStamp(root,plan)
  const started=Date.now()
  const r=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',timeout:2*60*60*1000,maxBuffer:32*1024*1024,
    env:{...process.env,NODE_TEST_CONTEXT:undefined,NODE_V8_COVERAGE:undefined,NODE_OPTIONS:'',NO_COLOR:'1'}})
  requireThat(r.status===0,'試験が失敗または中断しました')
  const finished=Date.now()
  requireThat(runStamp(root,plan)===stamp,'試験中に対象版が変更されました')
  const lines=r.stdout.split(/\r?\n/)
  const values=key=>lines.filter(l=>l.startsWith('# '+key+' ')).map(l=>l.slice(key.length+3))
  for(const key of ['fail','skipped','cancelled','todo','tests','pass']){
    const scores=values(key)
    requireThat(scores.length===1&&scores[0]===String(['pass','tests'].includes(key)?cases.length:0),'試験件数または状態不一致 '+key)
  }
  const records=tapRecords(lines,cases)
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
  for(const path of plan.sources)requireThat(measured.has(path),'Node 計測対象の不足')
  const execution={id:randomUUID(),started,finished,files:plan.sources.filter(path=>measured.has(path)),commandHash:digest(command)}
  const proof={format:proofFormat,origin:'node',execution,context:context(state),
    environment:[process.platform,process.arch,process.version].join(' '),
    coverage:{lines:linesPct,branches,functions},records}
  const bytes=Buffer.from(JSON.stringify(proof)+'\n')
  requireThat(bytes.length<=8*1024*1024,'観測記録が大きすぎます')
  const hash=digest(bytes)
  const decision=assessProof(snapshot(root),proof,hash)
  const manifest=JSON.stringify({format:proof.format,origin:proof.origin,evidence:hash})+'\n'
  if(output)saveProof(output,bytes,hash,manifest)
  return {adapter:'node',reportHash:digest(manifest),...decision}
}
export function quality([op,dir,flag,...rest]){
  requireThat(dir,'案件ディレクトリが必要です')
  const root=realpathSync(dir)
  requireThat(lstatSync(root).isDirectory(),'案件ディレクトリを確認してください')
  if(op==='scope'){
    const {plan,planHash}=preflight(root)
    const paths=[flag,...rest].map(path=>path?.replace(/^(?:\.\/)+/,''))
    requireThat(inScope(plan,paths),'品質計画の対象外です')
    return {planHash,paths:[flag,...rest]}
  }
  if(op==='init'&&(!flag||flag==='--apply')){
    const path=config(root)
    requireThat(!lstatSync(path,{throwIfNoEntry:false}),'既存の品質計画を保持しました')
    if(flag){
      mkdirSync(join(root,'.ai-se'),{recursive:true,mode:0o700})
      writeFileSync(config(root),JSON.stringify(template(),null,2)+'\n',{flag:'wx',mode:0o600})
    }
    return {path,created:!!flag,ready:false}
  }
  if(op==='gate'&&flag){
    const decision=quality(['verify',dir,flag,...rest])
    requireThat(decision.readyForReview,'審査保留。quality verify の各行と計画漏れを確認してください')
    return decision
  }
  if(op==='verify'&&flag){
    const bytes=controlBytes(resolve(flag),8*1024*1024)
    requireThat(bytes,'結果ファイルが必要です')
    const reportHash=digest(bytes)
    if(rest.length)requireThat(rest.length===1&&hashValue(rest[0])&&rest[0]===reportHash,'目録のSHA-256不一致')
    const result=parseJson(bytes)
    if([proofFormat,legacyProof].includes(result?.format))
      return {adapter:'replay',reportHash,pinned:rest.length===1,...verifyProof(root,flag,result)}
    const decision=judge(snapshot(root),result)
    const evidence=join(root,'.ai-se','evidence')
    requireThat(lstatSync(evidence,{throwIfNoEntry:false})?.isDirectory(),'証跡ディレクトリが必要です')
    for(const hash of new Set(result.results.map(row=>row.evidence))){
      const log=controlBytes(join(evidence,hash+'.log'))
      requireThat(log?.length&&digest(log)===hash,'証跡の欠落または内容不一致')
    }
    return {adapter:'reported',reportHash:digest(bytes),...decision}
  }
  if(op==='run'){
    requireThat(flag===undefined||flag&&!flag.startsWith('-'),'新規出力ディレクトリを指定してください')
    return runNode(root,flag)
  }
  requireThat(!flag,'余分な引数です')
  requireThat(['preflight','snapshot'].includes(op),'quality の操作を確認してください')
  const state=op==='preflight'?preflight(root):snapshot(root)
  const args=nodeArgs(state.plan)
  return {thresholds:{defaults:template().coverage,floor:state.floor,plan:state.plan.coverage},context:op==='snapshot'?context(state):undefined,nodeCommand:args?'node '+args.join(' '):null,project:state.plan.project,revision:state.plan.revision,levels:levels.length,
    cases:state.cases.map(c=>c.id),planHash:state.planHash,fingerprint:state.fingerprint}
}
export function invoke(args){
  requireThat(args.length===2||args.length===3||args[0]==='scope'&&args.length>3||['verify','gate'].includes(args[0])&&args.length===4,'quality init DIR [--apply] | preflight|snapshot DIR | scope DIR PATH... | run DIR [NEW_DIR] | verify|gate DIR REPORT.json [SHA256]')
  return quality(args)
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(invoke(process.argv.slice(2)),null,2))}
  catch(e){console.error(e instanceof SyntaxError?'品質計画または試験結果のJSON形式不正':e.message);process.exitCode=1}
}

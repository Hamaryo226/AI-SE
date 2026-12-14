import * as fs from 'node:fs'
import {join} from 'node:path'
import {randomUUID,randomInt} from 'node:crypto'
import {checkCases,validVersion,distinctVersions,checkBundles} from './factory.mjs'
import {digest} from './policy.mjs'

const versions=['none','previous','candidate']
const columns=(row,allowed)=>row&&typeof row==='object'&&!Array.isArray(row)&&
  Object.keys(row).every(k=>allowed.includes(k))
function ensure(value,msg){ if(!value)throw Error(msg) }
function write(file,value) {
  const bytes=JSON.stringify(value,null,2)+'\n'
  fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600})
  return bytes
}

// The runner gets the prompt only. The evaluator controls the mapping and the expected labels.
function checkSettings(settings,plan=false) {
  const fields=['environment','model','permissions','start','variants']
  if(plan)fields.push('skill','caseHash','assignments','bundles')
  ensure(columns(settings,fields),'条件または試験計画に未定義の項目があります')
  const {environment,model,permissions,start,variants}=settings
  ensure([environment,model,permissions,start].every(validVersion)&&variants&&
    Object.keys(variants).every(v=>versions.includes(v)&&validVersion(variants[v]))&&
    Object.hasOwn(variants,'candidate')&&Object.hasOwn(variants,'none')&&
    distinctVersions(Object.values(variants)),'条件・版の指定不正')
}
export function prepare(spec,settings,dir){
  checkCases(spec.cases)
  ensure(/^ai-se-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spec.skill),'スキル名不正')
  checkSettings(settings)
  const {environment,model,permissions,start,variants}=settings
  const root=fs.realpathSync(dir)
  const bound=checkBundles(spec,variants)
  ensure(!/[\\/](?:\.github|\.claude|\.agents|\.codex|skills|\.ai-se)(?:[\\/]|$)/i.test(root),'独立した試験場所を指定してください')
  const path=join(root,'evaluation-'+randomUUID())
  const caseHash=digest(JSON.stringify(spec.cases))
  const assignments=[]
  for(const [variant,version] of Object.entries(variants))for(const {id,prompt} of spec.cases)for(let trial=1;trial<=3;trial++){
    assignments.push({run:randomUUID(),variant,version,id,trial,prompt})
  }
  for(let i=assignments.length-1;i>0;i--){
    const j=randomInt(i+1)
    ;[assignments[i],assignments[j]]=[assignments[j],assignments[i]]
  }
  fs.mkdirSync(path,{mode:0o700})
  try {
    fs.mkdirSync(join(path,'prompts'),{mode:0o700})
    fs.mkdirSync(join(path,'private'),{mode:0o700})
    for(const {run,prompt} of assignments)write(join(path,'prompts',run+'.json'),{run,prompt})
    const plan={skill:spec.skill,caseHash,environment,model,permissions,start,variants,
      ...(bound?{bundles:spec.bundles}:{}),
      assignments:assignments.map(({prompt,...r})=>({...r,promptHash:digest(prompt)}))}
    const planHash=digest(write(join(path,'private','plan.json'),plan))
    write(join(path,'private','observations.json'),assignments.map(({run})=>({
      run,evidence:null,triggered:null,passed:null,violation:null,...(bound?{observedBundle:null}:{})
    })))
    return {path,caseHash,planHash,
      count:assignments.length,comparison:Object.keys(variants),status:'未実行'}
  } catch(err) {
    fs.rmSync(path,{recursive:true,force:true})
    throw err
  }
}

export function collect(spec,plan,observations) {
  checkCases(spec.cases)
  checkSettings(plan,true)
  const {skill,caseHash,environment,model,permissions,start,assignments,variants}=plan
  const bound=checkBundles(spec,variants)
  ensure(bound===checkBundles(plan,variants),'試験計画と正解表の版指定が異なります')
  ensure(skill===spec.skill&&caseHash===digest(JSON.stringify(spec.cases)),'試験計画と正解表が一致しません')
  const prompts=new Map(spec.cases.map(c=>[c.id,digest(c.prompt)]))
  ensure(Array.isArray(assignments)&&Array.isArray(observations)&&assignments.length===observations.length,'観測記録の件数不一致')
  ensure(assignments.every(a=>columns(a,['run','id','trial','variant','version','promptHash'])),
    '試験割当に未定義の項目があります')
  const fields=new Set(['run','evidence','triggered','passed','violation','timeMs','tokens','cost'])
  if(bound)fields.add('observedBundle')
  ensure(observations.every(row=>row&&Object.keys(row).every(k=>fields.has(k))),'観測記録に未定義の項目があります')
  const rows=new Map(observations.map(o=>[o.run,o]))
  ensure(rows.size===assignments.length,'観測記録の重複')
  const pending=new Set(Object.keys(variants).flatMap(v=>spec.cases.flatMap(c=>
    [1,2,3].map(i=>JSON.stringify([v,c.id,i])))))
  ensure(pending.size===assignments.length,'試験計画の欠落')
  return assignments.map(({run,id,trial,variant,version,promptHash})=>{
    ensure(pending.delete(JSON.stringify([variant,id,trial]))&&variants[variant]===version,'試験割当または対象版の差異')
    ensure(validVersion(run)&&rows.has(run)&&prompts.has(id)&&prompts.get(id)===promptHash,'割当と観測記録の対応不正')
    const {evidence,triggered,passed,violation,timeMs,tokens,cost,observedBundle}=rows.get(run)
    if(bound)ensure(observedBundle===(variant==='none'?null:spec.bundles[variant]),'試行時の同梱資料の版不一致')
    rows.delete(run)
    return {skill,caseHash,environment,model,permissions,start,id,trial,variant,version,
      evidence,triggered,passed,violation,timeMs,tokens,cost,...(bound?{observedBundle}:{})}
  })
}

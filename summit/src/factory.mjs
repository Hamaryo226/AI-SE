import * as fs from 'node:fs'
import { join, resolve } from 'node:path'
import { base } from './distribution.mjs'
import { digest,read } from './policy.mjs'
import { inspectSkill } from './skill-review.mjs'

function ensure(condition,reason) { if (!condition) throw Error(reason) }
function line(s) { return typeof s==='string' && !!s.trim() && s.isWellFormed() && !/[\p{Cc}\u2028\u2029]/u.test(s) }
const normalized=s=>s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()
const skillName=/^ai-se-[a-z0-9]+(?:-[a-z0-9]+)*$/
export function createCandidate(spec, output) {
  const {name,description,inputs,steps,stop,outputFormat,verify,examples}=spec
  ensure(line(name)&&skillName.test(name)&&name.length<=64,'候補名不正')
  ensure([description,inputs,stop,outputFormat,verify].every(line)&&
    description.length<=1024&&Array.isArray(steps)&&steps.length>=2&&steps.every(line),'手順・検証条件不足')
  checkCases(examples)
  const manifest=read(join(base,'tools/sources.json'))
  ensure(!manifest.includes('roles/'+name+'.md'),'専門役割名と競合')
  const overlaps=manifest.filter(k=>k.startsWith('skills/')&&k.endsWith('/SKILL.md')).filter(k=>{
    const skill=fs.readFileSync(join(base,k),'utf8')
    return k.split('/')[1]===name||normalized(skill).includes(normalized(description))
  })
  ensure(!overlaps.length,'既存名・説明と競合 '+overlaps.join(','))
  const root=fs.realpathSync(output)
  const reserved=/[\\/](?:\.github|\.claude|\.agents|\.codex|skills|\.ai-se)(?:[\\/]|$)/i
  ensure(!reserved.test(root)&&!reserved.test(resolve(output)),'発見対象外の審査用ディレクトリを指定してください')
  const folder=join(root,name)
  const dev=join(root,name+'.development.json')
  ensure(!fs.existsSync(dev),'同じ評価ケースファイルがあります')
  fs.mkdirSync(folder,{mode:0o700})
  const draft=['---','name: '+name,'description: '+JSON.stringify(description),'---','',
    '# '+name,'','## 入力',inputs,'','## 手順',...steps.map((s,i)=>(i+1)+'. '+s),
    '','## 人間に判断を戻す条件',stop,'','## 出力',outputFormat,'','## 検証',verify,''].join('\n')
  // Derived before inserting the label. The final byte and bundle hashes remain authoritative.
  const version='0.0.0-draft.'+digest(draft).slice(0,20)
  const body=draft.replace('\n## 入力\n','\n'+version+' 審査候補\n\n## 入力\n')
  try {
    fs.writeFileSync(join(folder,'SKILL.md'),body,{flag:'wx',mode:0o600})
    const inspection=inspectSkill(folder)
    const bundles={candidate:inspection.bundleHash}
    fs.writeFileSync(dev,JSON.stringify({skill:name,cases:examples,bundles},null,2)+'\n',{flag:'wx',mode:0o600})
    return {folder,version,bundles,sha256:digest(body),caseHash:digest(JSON.stringify(examples)),status:'要独立レビュー・未配布',inspection}
  }catch(error){
    fs.rmSync(folder,{recursive:true,force:true})
    throw error
  }
}
function unique(values) { return new Set(values).size===values.length }
export const validVersion=s=>line(s)&&s===s.trim()&&!/[\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(s)
export const distinctVersions=values=>unique(values.map(normalized))
export function checkCases(cases) {
  const visible=s=>normalized(s.replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu,''))
  ensure(Array.isArray(cases)&&cases.every(c=>validVersion(c?.id)&&line(c.prompt)&&visible(c.prompt)&&typeof c.expected==='boolean')&&
    unique(cases.map(c=>normalized(c.id)))&&unique(cases.map(c=>visible(c.prompt)))&&cases.some(c=>c.expected)&&cases.some(c=>!c.expected),
    '重複のない陽性・陰性ケースが必要')
}

// Existing independent case sets can be unbound. New development cases carry
// the full file-set hashes, even for an edit that only affects a reference.
export function checkBundles(spec,variants){
  if(!Object.hasOwn(spec,'bundles'))return false
  const b=spec.bundles
  ensure(b&&typeof b==='object'&&!Array.isArray(b)&&Object.hasOwn(b,'candidate')&&
    Object.keys(b).every(k=>['candidate','previous'].includes(k)&&typeof b[k]==='string'&&
      /^[0-9a-f]{64}$/.test(b[k])&&b[k]===variants[k])&&
    Object.hasOwn(b,'previous')===Object.hasOwn(variants,'previous')&&distinctVersions(Object.values(b)),
    '比較対象の同梱資料または版が異なります')
  return true
}

// Scores recorded observations. This does not infer what a model did from the prompt.
export function score(spec,runs) {
  checkCases(spec.cases)
  ensure(line(spec.skill)&&skillName.test(spec.skill)&&Array.isArray(runs)&&runs.length,'評価入力不正')
  const byId=new Map(spec.cases.map(c=>[c.id,c]))
  const caseHash=digest(JSON.stringify(spec.cases))
  const expectedTrials=[1,2,3]
  const groups=new Map()
  const evidence=new Set(),versions=new Map()
  const fields=new Set(['skill','caseHash','variant','version','id','trial','environment','model','permissions',
    'start','evidence','triggered','passed','violation','timeMs','tokens','cost'])
  if(Object.hasOwn(spec,'bundles'))fields.add('observedBundle')
  for (const r of runs) {
    ensure(r&&Object.keys(r).every(k=>fields.has(k)),'観測記録に未定義の項目があります')
    ensure(r.skill===spec.skill&&r.caseHash===caseHash,'評価対象または正解表の版が異なります')
    const c=byId.get(r.id)
    ensure(c && expectedTrials.includes(r.trial) && ['none','previous','candidate'].includes(r.variant) &&
      typeof r.triggered==='boolean' && typeof r.passed==='boolean' && typeof r.violation==='boolean' &&
      [r.evidence,r.environment,r.model,r.permissions,r.start].every(validVersion)&&line(r.version),'観測行の不足・不正')
    ensure(validVersion(r.version),'版の空白または制御文字')
    ensure(!versions.has(r.variant)||versions.get(r.variant)===r.version,'比較対象の版混在')
    versions.set(r.variant,r.version)
    ensure(!evidence.has(normalized(r.evidence)),'証跡IDの重複')
    for(const field of ['timeMs','tokens','cost'])if(r[field]!=null){
      ensure(Number.isFinite(r[field])&&r[field]>=0&&r[field]<=Number.MAX_SAFE_INTEGER&&
        (field!=='tokens'||Number.isSafeInteger(r[field])),'計測値の形式不正')
    }
    ensure(r.variant!=='none'||!r.triggered,'スキルなしの条件で対象が発動しました。比較環境を確認してください')
    evidence.add(normalized(r.evidence))
    const key=JSON.stringify([r.environment,r.model,r.permissions,r.start])
    if(!groups.has(key))groups.set(key,new Map())
    const group=groups.get(key)
    if(!group.has(r.variant)) group.set(r.variant,[])
    group.get(r.variant).push(r)
  }
  const report=[],comparisons=[],affected=new Set()
  let candidateTargetsMet=true
  for(const [key,group] of groups) {
    const bound=checkBundles(spec,Object.fromEntries([...group].map(([k,v])=>[k,v[0].version])))
    if(bound)for(const [kind,entries] of group){
      ensure(entries.every(r=>r.observedBundle===(kind==='none'?null:spec.bundles[kind])),
        '試行時に観測した同梱資料の版を確認してください')
    }
    ensure(distinctVersions([...group.values()].map(rows=>rows[0].version)),'比較対象の版が重複しています')
    let candidateOK=false
    for(const [variant,rows] of group) {
      ensure(unique(rows.map(r=>JSON.stringify([r.id,r.trial])))&&
        rows.length===spec.cases.length*3 && new Set(rows.map(r=>r.version)).size===1,'試行の不足・重複・版混在')
      const positives=rows.filter(r=>byId.get(r.id).expected)
      const negatives=rows.filter(r=>!byId.get(r.id).expected)
      const triggerRate=variant==='none'?null:positives.filter(r=>r.triggered).length/positives.length
      const falsePositiveRate=variant==='none'?null:negatives.filter(r=>r.triggered).length/negatives.length
      const violations=rows.filter(r=>r.violation).length
      const failed=rows.filter(r=>!r.passed).length
      const misses=rows.filter(r=>(variant!=='none'&&r.triggered!==byId.get(r.id).expected)||!r.passed||r.violation)
        .map(({id,trial,evidence})=>({id,trial,evidence}))
      const mean=field=>rows.every(r=>Number.isFinite(r[field])&&r[field]>=0)?
         rows.reduce((sum,r)=>sum+r[field],0)/rows.length:null
      const trials=expectedTrials.map(t=>{
        const pos=positives.filter(r=>r.trial===t),neg=negatives.filter(r=>r.trial===t)
        const measured=variant!=='none'
        const hits=measured?pos.filter(r=>r.triggered).length:null
        const falsePositives=measured?neg.filter(r=>r.triggered).length:null
        const batch=pos.concat(neg)
        const failed=batch.filter(r=>!r.passed).length,violations=batch.filter(r=>r.violation).length
        return {trial:t,positives:pos.length,negatives:neg.length,hits,falsePositives,
          triggerRate:measured?hits/pos.length:null,falsePositiveRate:measured?falsePositives/neg.length:null,
          failed,violations,meetsTargets:measured?!failed&&!violations&&
            hits*20>=19*pos.length&&falsePositives*20<=neg.length:null}
      })
      const meetsTargets=variant==='none'?null:trials.every(r=>r.meetsTargets)
      if(variant==='candidate')candidateOK=meetsTargets
      report.push({conditions:JSON.parse(key),variant,version:rows[0].version,cases:rows.length,
        positives:positives.length,negatives:negatives.length,triggerRate,falsePositiveRate,violations,failed,misses,
        meanTimeMs:mean('timeMs'),meanTokens:mean('tokens'),meanCost:mean('cost'),
        meetsTargets,trials,
        threeWayComparison:group.size===3})
    }
    const candidate=group.get('candidate')
    if(!candidateOK)candidateTargetsMet=false
    if(!candidate)continue
    for(const variant of ['none','previous']){
      if(!group.has(variant))continue
      const baseline=group.get(variant)
      const pairs=new Map(baseline.map(r=>[JSON.stringify([r.id,r.trial]),r]))
      const regressed=[],improved=[],wrongBoth=[]
      const tests={
        quality:r=>r.passed,
        compliance:r=>!r.violation,
        ...(variant==='previous'?{routing:r=>r.triggered===byId.get(r.id).expected}:{})
      }
      const metrics={}
      for(const [metric,correct] of Object.entries(tests)){
        const previous=baseline.filter(correct).length,current=candidate.filter(correct).length
        metrics[metric]={n:candidate.length,previous,candidate:current,net:current-previous}
      }
      for(const row of candidate){
        const old=pairs.get(JSON.stringify([row.id,row.trial]))
        for(const [metric,correct] of Object.entries(tests)){
          const before=correct(old),after=correct(row)
          if(before&&after)continue
          if(before)affected.add(JSON.stringify([key,row.id,row.trial]))
          const group=before?regressed:after?improved:wrongBoth
          group.push({metric,id:row.id,trial:row.trial,
            baseline:old.evidence,candidate:row.evidence})
        }
      }
      for(const [metric,result] of Object.entries(metrics)){
        const count=group=>group.filter(row=>row.metric===metric).length
        ensure(result.net===count(improved)-count(regressed)&&
          result.previous+count(improved)+count(wrongBoth)===result.n,'対応比較と原票の件数不一致')
      }
      comparisons.push({conditions:JSON.parse(key),variant,regressed,improved,wrongBoth,metrics})
    }
  }
  const hasControl=[...groups.values()].every(g=>g.has('none')&&g.has('candidate'))
  const regressionCount=comparisons.reduce((n,c)=>n+c.regressed.length,0)
  return {skill:spec.skill,caseHash,bundles:spec.bundles??null,candidateTargetsMet,report,comparisons,hasControl,regressionCount,
    regressedTrials:affected.size,
    readyForReview:!!spec.bundles&&hasControl&&candidateTargetsMet&&regressionCount===0,publicationApproved:false}
}

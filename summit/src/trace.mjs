import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import {parseJson, digest } from './policy.mjs'
import { update, slides } from '../office/documents.mjs'
import { unpack } from '../office/package.mjs'

function requireThat(ok,message) { if(!ok) throw Error(message) }
const id = s => typeof s==='string' && /^[A-Z][A-Z0-9-]+$/.test(s)
function bytes(root,name) {
  requireThat(typeof name==='string' && !isAbsolute(name),'証跡の参照名不正')
  const file=realpathSync(resolve(root,name))
  const rel=relative(realpathSync(root),file)
  requireThat(!isAbsolute(rel)&&rel.split(sep)[0]!=='..','範囲外の証跡')
  const stat=statSync(file)
  requireThat(stat.isFile() && stat.size>0 && stat.size<=64*1024*1024,'証跡サイズ不正')
  return readFileSync(file)
}
export function fileDigest(root,name) { return digest(bytes(root,name)) }

const profile='lab-model-v2'
const report='lab/evidence.json'
const catalog='lab/stories.json'
const office='office/examples/membership/'

function officeArtifacts(root,ref,json) {
  const record=json(office+'report.json')
  const {changes}=json('office/impact.json')
  requireThat(changes.D3.value.startsWith('LAB-US-02　') && changes.D25.value.startsWith('LAB-TC-02　') &&
    record.original===ref('office/templates/impact.xlsx').sha256 &&
    equal(record.changed.slice().sort(),Object.keys(changes).sort()),'影響調査表の対象不一致')
  const book=update(bytes(root,'office/templates/impact.xlsx'),json('office/impact.json')).output
  const deck=slides(bytes(root,'office/templates/briefing.pptx'),json('office/briefing.json'))
  const items=[['impact.xlsx','saved'],['impact.pdf','pdfSHA256'],['briefing.pptx','deckSHA256']].map(([file,key])=>{
    const artifact=ref(office+file)
    requireThat(artifact.sha256===record[key],'成果物と出力記録の版不一致 '+file)
    return artifact
  })
  requireThat(equal(unpack(book),unpack(bytes(root,office+'impact.xlsx'))) &&
    equal(unpack(deck),unpack(bytes(root,office+'briefing.pptx'))),'納品候補と作成指示の不一致')
  return items
}

// Use the Axx -> Rxx relationships from the acceptance table. These are links,
// not claims that a model test covers every obligation in the project.
function projectLinks(requirements,acceptance) {
  const known=new Set(Array.from(requirements.matchAll(/^\|\s*(R\d+)\s*\|/gm),m=>m[1]))
  const groups=new Map()
  for(const [,group,column] of acceptance.matchAll(/^\|\s*(A\d+)\s*\|([^|\n]+)\|/gm)){
    const ids=column.trim().split('・')
    requireThat(!groups.has(group)&&ids.every(r=>known.has(r)),'要件と受入基準の対応不正 '+group)
    groups.set(group,ids)
  }
  return groups
}

// Reading a ledger must never execute code from the directory being inspected.
// Only tools/lab-trace.mjs reruns the model, before publishing a candidate.
export function labLedger(root) {
  const hashes=new Map()
  const ref=file=>{
    if(!hashes.has(file))hashes.set(file,fileDigest(root,file))
    return {file,sha256:hashes.get(file)}
  }
  const text=file=>{
    const data=bytes(root,file)
    hashes.set(file,digest(data))
    return data.toString('utf8')
  }
  const json=file=>parseJson(text(file))
  const stories=json(catalog)
  const saved=json(report)
  const inputs=['lab/model.mjs','lab/run.mjs','lab/legacy/spec.md','lab/legacy/members.csv']
  const sources=inputs.map(text)
  requireThat(saved.inputSha256===digest(JSON.stringify(sources)),'モデル入力の版不一致')
  requireThat(Object.keys(stories).length===11 && saved.steps.length===11 &&
    saved.identicalNonTimingResults===3 && saved.timings.length===3 &&
    saved.timings.every(t=>[t.scanMs,t.indexMs].every(a=>Array.isArray(a)&&a.length===5&&
      a.every(n=>Number.isFinite(n)&&n>=0))),'実証課題または測定記録の不足')
  const groups=projectLinks(text('docs/requirements.md'),text('docs/acceptance.md'))
  const symbols=new Set(Array.from(sources[0].matchAll(/^export (?:class|const|function) (\w+)/gm),m=>m[1]))
  const regression=text('test/lab.test.mjs')
  const entries=saved.steps.map(({sprint,story,test,title,requirement:group,method,checked,humanReview},step)=>{
    const n=String(step).padStart(2,'0')
    const plan=stories[story]
    requireThat(sprint===step && story==='LAB-US-'+n && test==='LAB-TC-'+n && plan &&
      groups.has(group) && humanReview==='未実施','実証試験の対応不正 '+step)
    for(const field of ['request','acceptance','designNote','decision','unverified','handoff']){
      requireThat(typeof plan[field]==='string'&&plan[field].trim(),'課題の記載不足 '+story+' '+field)
    }
    requireThat(plan.symbols.every(s=>symbols.has(s)) && method.split(', ').every(s=>plan.symbols.includes(s)) &&
      plan.regression.length && plan.regression.every(t=>regression.includes("test('"+t+" ")) &&
      plan.related.length>0,'変更対象・試験の対応不正 '+story)
    requireThat(Object.keys(plan.expected).length>0,'期待値の欠落 '+story)
    for(const [path,value] of Object.entries(plan.expected)){
      const observed=path.split('.').reduce((obj,k)=>obj?.[k],checked)
      requireThat(equal(value,observed),'期待値と観測結果の不一致 '+test+' '+path)
    }
    const artifacts=story==='LAB-US-02'?officeArtifacts(root,ref,json):[]
    return {requirement:'LAB-REQ-'+n,story,criterion:'LAB-AC-'+n,design:'LAB-DD-'+n,
      group,projectRequirements:groups.get(group),title,method,test,step,scope:'model',outcome:'passed',
      request:plan.request,acceptance:plan.acceptance,designNote:plan.designNote,decision:plan.decision,
      changes:[{...ref('lab/model.mjs'),symbols:plan.symbols}],related:plan.related.map(ref),
      regression:plan.regression,correction:plan.correction??null,
      evidence:{...ref(report),pointer:'/steps/'+step,observedSha256:digest(JSON.stringify(checked))},
      artifacts,unverified:plan.unverified,handoff:plan.handoff,
      independentReview:'not-assessed',humanAcceptance:'not-assessed'}
  })
  return {profile,requirements:entries.map(r=>r.requirement),catalog:ref(catalog),
    references:['docs/requirements.md','docs/acceptance.md',...inputs,'test/lab.test.mjs',
      office+'report.json','office/templates/impact.xlsx','office/templates/briefing.pptx'].map(ref),
    repeatCount:saved.identicalNonTimingResults,entries}
}

function checkLab(root,ledger) {
  const {entries,...header}=ledger
  const {entries:expected,...baseline}=labLedger(root)
  requireThat(equal(header,baseline),'実証台帳の要件一覧または参照版不一致')
  for(const r of entries){
    const target=expected.find(e=>e.test===r.test)
    requireThat(target && equal(r,target),'実証試験の対応または版不一致 '+r.test)
  }
}

// Coverage measures the presence of links. Missing rows and open tests are
// reported separately from review and acceptance.
export function trace(root,ledger) {
  const {requirements,entries}=ledger
  requireThat(Array.isArray(requirements)&&requirements.length&&requirements.every(id)&&
    new Set(requirements).size===requirements.length&&Array.isArray(entries),'要件一覧不正')
  const lab=ledger.profile===profile || requirements.some(r=>/^LAB-REQ-\d{2}$/.test(r)) ||
    entries.some(r=>r.evidence?.file===report)
  if(lab)checkLab(root,ledger)
  const missing=new Set(requirements)
  const byTest=new Map()
  const open=[]
  const indexes={byRequirement:{},byStory:{},byCriterion:{},byDesign:{},byChange:{},byEvidence:{},byArtifact:{}}
  if(lab)Object.assign(indexes,{byGroup:{},byProjectRequirement:{},byRelated:{},byRegression:{}})
  for(const r of entries){
    requireThat(requirements.includes(r.requirement)&&[r.story,r.criterion,r.design,r.test].every(id),'追跡ID不正')
    requireThat(!byTest.has(r.test),'試験ID重複')
    requireThat(Array.isArray(r.changes)&&r.changes.length&&r.evidence,'参照不足')
    const artifacts=r.artifacts??[]
    requireThat(Array.isArray(artifacts),'成果物一覧不正')
    if(!lab)for(const ref of [...r.changes,r.evidence,...artifacts]){
      requireThat(fileDigest(root,ref.file)===ref.sha256,'変更または証跡の版不一致 '+r.test)
    }
    requireThat(['passed','failed','pending'].includes(r.outcome)&&['model','integration','live'].includes(r.scope),'試験結果不正')
    function link(index,key){
      if(!Object.hasOwn(index,key))Object.defineProperty(index,key,{value:[],enumerable:true})
      if(!index[key].includes(r.test))index[key].push(r.test)
    }
    link(indexes.byRequirement,r.requirement)
    link(indexes.byStory,r.story)
    link(indexes.byCriterion,r.criterion)
    link(indexes.byDesign,r.design)
    for(const ref of r.changes){
      link(indexes.byChange,ref.file)
      if(lab)for(const symbol of ref.symbols)link(indexes.byChange,ref.file+'#'+symbol)
    }
    link(indexes.byEvidence,r.evidence.file)
    if(lab){
      link(indexes.byEvidence,r.evidence.file+'#'+r.evidence.pointer)
      link(indexes.byGroup,r.group)
      for(const req of r.projectRequirements)link(indexes.byProjectRequirement,req)
      for(const ref of r.related)link(indexes.byRelated,ref.file)
      for(const name of r.regression)link(indexes.byRegression,name)
    }
    for(const ref of artifacts)link(indexes.byArtifact,ref.file)
    byTest.set(r.test,lab?r:{story:r.story,requirement:r.requirement,criterion:r.criterion,design:r.design,
      changes:r.changes,evidence:r.evidence,artifacts,outcome:r.outcome,scope:r.scope})
    missing.delete(r.requirement)
    if(r.outcome!=='passed')open.push(r.test)
  }
  return {total:requirements.length,linked:requirements.length-missing.size,missing:[...missing],open,
    coverage:(requirements.length-missing.size)/requirements.length,
    byTest:Object.fromEntries(byTest),...indexes,scope:[...new Set(entries.map(r=>r.scope))],
    independentReview:'not-assessed',humanAcceptance:'not-assessed'}
}

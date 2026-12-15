// Exercise only disposable copies of unfilled plans with fabricated contents.
import {mkdtempDisposableSync,cpSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {candidate,digest} from './candidate.mjs'
const hash=b=>createHash('sha256').update(b).digest('hex')
const json=f=>JSON.parse(readFileSync(f))
using space=mkdtempDisposableSync(join(tmpdir(),'aise-G6d-'))
const base=join(import.meta.dirname,'preflight/g6')
const dir=join(space.path,'control')
const copy=join(space.path,'candidate')
candidate(copy)
const {report}=await import(pathToFileURL(join(copy,'office/field-review.mjs')))
cpSync(join(base,'office'),dir,{recursive:true})
const initial=report(dir)
assert.deepEqual(initial,json(join(base,'office-empty.json')))
const office={}
for(const os of ['windows','macos'])for(const format of ['xlsx','xlsm'])for(const change of ['cells','media']){
  const id=[os,format,change].join('-')
  const file=join(dir,id+'.json')
  const bytes=readFileSync(file)
  const edits={
    oldVersion:s=>s.release='0.16.41',otherOS:s=>s.os=os==='macos'?'windows':'macos',wrongFormat:s=>s.format='xls',
    plan:s=>s.expected.pages++,missingPage:s=>s.pages.pop(),duplicateSlide:s=>s.slides[1]=s.slides[0],missingExcel:s=>s.excel.pop(),
    noReviewer:s=>{s.source='実機';s.pages[0].status='合格';s.pages[0].observation='試験用の架空申告'
      s.environment={osVersion:'test',excelVersion:'test',powerPointVersion:'test'};s.human.at='2020-01-01T00:00:00.000Z'}
  }
  for(const [name,edit] of Object.entries(edits)){
    const sheet=JSON.parse(bytes)
    edit(sheet)
    writeFileSync(file,JSON.stringify(sheet))
    assert.throws(()=>report(dir),name==='noReviewer'?/目視担当者/:/A06/,name)
    office[name]=(office[name]??0)+1
    writeFileSync(file,bytes)
  }
  const mock=JSON.parse(bytes)
  mock.source='模擬'
  for(const rows of [mock.excel,mock.pages,mock.slides])for(const r of rows)Object.assign(r,{status:'合格',observation:'架空の観測'})
  writeFileSync(file,JSON.stringify(mock))
  const result=report(dir)
  assert.deepEqual([result.deliverables.recorded,result.deliverables.unverified,result.readyForReview,result.humanAcceptance],[0,24,false,'未判定'])
  writeFileSync(file,bytes)
}
assert.deepEqual(report(dir),initial)
const original=json(join(base,'recovery.json'))
const ids=['T38','T38-checkpoint','T39','T40','T41','T43','T44','T45']
assert.deepEqual(original.rows.map(x=>x.id),ids)
function inspect(form,plan){
  const issues=new Set()
  const seen=new Set(),proofs=new Set()
  if(form.release!=='0.16.42'||form.zipSHA256!==digest)issues.add('version')
  if(!form.authorized)issues.add('not-authorized')
  for(const r of form.rows){
    if(seen.has(r.id)||!ids.includes(r.id)){issues.add('grid');continue}
    seen.add(r.id)
    if(r.expected!==original.rows.find(a=>a.id===r.id).expected)issues.add('condition')
    if(Object.keys(original.rows[0]).some(k=>r[k]===null||r[k]===undefined||r[k]==='')){issues.add('missing');continue}
    if(r.approvalId!==plan.approvalId||r.dbVersion!==plan.dbVersion||r.sourceHash!==plan.sources[r.id])issues.add('scope')
    if(r.operator===r.reviewer)issues.add('roles')
    if(![r.evidenceHash,r.sourceHash,r.checkpointHash].every(v=>/^[a-f0-9]{64}$/.test(v))||proofs.has(r.evidenceHash))issues.add('proof')
    proofs.add(r.evidenceHash)
    if([r.missing,r.duplicate,r.unexplained].some(n=>n!==0))issues.add('differences')
    if(!Number.isSafeInteger(r.deliveryAttempts)||r.deliveryAttempts<0)issues.add('attempts')
    if(r.restored!==true)issues.add('restore')
  }
  if(seen.size!==ids.length)issues.add('grid')
  return [...issues].sort()
}
const plan={approvalId:'test-only',dbVersion:'test-only',sources:Object.fromEntries(ids.map(id=>[id,hash('source-'+id)]))}
const mock=structuredClone(original)
assert.deepEqual(inspect(original,plan),['missing','not-authorized'])
mock.authorized=true
for(const r of mock.rows)Object.assign(r,{approvalId:plan.approvalId,dbVersion:plan.dbVersion,sourceHash:plan.sources[r.id],operator:'fixture-a',
  startedUTC:'2020-01-01T00:00:00.000Z',checkpointHash:hash('test-'+r.id),actual:'構造検査用の例',
  missing:0,duplicate:0,unexplained:0,deliveryAttempts:0,evidenceHash:hash('proof-'+r.id),restored:true,reviewer:'fixture-b'})
assert.deepEqual(inspect(mock,plan),[])
const recovery={}
for(const [name,edit] of Object.entries({version:x=>x.zipSHA256=hash('old'),grid:x=>x.rows[0]=x.rows[1],
  condition:x=>x.rows[0].expected='changed',missing:x=>x.rows[0].actual=null,scope:x=>x.rows[0].sourceHash=x.rows[1].sourceHash,
  roles:x=>x.rows[0].reviewer=x.rows[0].operator,proof:x=>x.rows[1].evidenceHash=x.rows[0].evidenceHash,
  differences:x=>x.rows[0].unexplained=1,attempts:x=>x.rows[0].deliveryAttempts=-1,restore:x=>x.rows[0].restored=false})){
  const test=structuredClone(mock);edit(test);const issues=inspect(test,plan);assert.ok(issues.includes(name));recovery[name]=issues
}
console.log(JSON.stringify({candidate:digest,source:'synthetic-only',office,mockSheetsIgnored:8,officeMeasured:0,
  recovery,dbRuns:0,approvalVerified:false,executionAllowed:false},null,2))

import assert from 'node:assert/strict'
import test from 'node:test'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempDisposableSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {review} from '../relay/review.mjs'
import {routes} from '../relay/routes.mjs'
import {acceptance,examine} from '../relay/basis.mjs'

const story=join(base,'examples/story'),history=join(story,'history.json')
const files=join(base,'relay/examples'),checkpoint=join(files,'checkpoint.json')
const pin=file=>digest(readFileSync(file))
const args=[story,history,checkpoint,pin(checkpoint)]
const save=(file,data)=>writeFileSync(file,JSON.stringify(data,null,2)+'\n')
test('全41草案に仮記号・旧原票を記入した場合は保留し、設計保留と検査理由を分ける',()=>{
  using area=mkdtempDisposableSync(join(tmpdir(),'引継ぎ事前照合-'))
  const folder=join(area.path,'草案'),spec=join(area.path,'spec.json')
  mkdirSync(folder)
  const senders=Object.keys(routes)
  const roles=new Set([...senders,...Object.values(routes).flatMap(Object.keys)])
  const actors=Object.fromEntries([...roles].map((name,i)=>[name,'actor-'+i]))
  actors.backend='dev-1'
  save(spec,{...read(join(files,'spec.json')),actors,senders})
  const {packets}=review('template',...args,spec)
  for(const packet of Object.values(packets)){
    for(const key in packet.sections)packet.sections[key]='合成例の対象範囲を確認 '+key
  }
  const original=read(join(files,'observed',acceptance))
  Object.assign(packets[acceptance],{sections:original.sections,basis:original.basis})
  const persist=group=>Object.entries(group).forEach(([k,v])=>save(join(folder,k),v))
  const run=cmd=>review(cmd,...args,spec,folder)
  persist(packets)
  const good=run('preflight')
  assert.equal(good.status,'hold')
  assert.equal(good.packetCount,41)
  assert.equal(good.fields,152)
  assert.equal(good.withheld.length,3)
  assert.deepEqual(good.findings,[])
  assert.equal(good.proposedPlanHash,digest(JSON.stringify(run('record'),null,2)+'\n'))
  const old=original.basis.comparisons[0]
  for(const [type,reason] of [['blank','placeholder'],[old.file,'earlier-file'],[old.sha256,'unbound-hash']]){
    const group=structuredClone(packets)
    for(const {sections} of Object.values(group)){
      if(type==='blank')for(const key in sections)sections[key]='Ｔ．Ｂ．Ｄ．'
      else sections[Object.keys(sections)[0]]+=' '+type
    }
    persist(group)
    const report=run('preflight')
    assert.equal(report.proposedPlanHash,null)
    const all=report.findings.filter(row=>row.reason===reason)
    assert.equal(all.length,type==='blank'?152:41)
    assert.equal(new Set(all.map(r=>r.from+'--'+r.to)).size,41)
    assert.throws(()=>run('record'))
  }
})

test('CLIは照合、草案不足、構造不正を区別し、計画・草案やエラーに原文を含めない',()=>{
  using area=mkdtempDisposableSync(join(tmpdir(),'引継ぎ CLI-'))
  const folder=area.path,packet=join(folder,acceptance)
  const spec=join(files,'spec.json')
  for(const name of Object.keys(read(join(files,'plan.json')).inventory))
    writeFileSync(join(folder,name),readFileSync(join(files,'observed',name)))
  function run(cmd,status){
    const r=spawnSync(process.execPath,[join(base,'ai-se.mjs'),'relay',cmd,...args,spec,folder],
      {encoding:'utf8',cwd:folder})
    assert.equal(r.status,status,r.stderr)
    assert.doesNotMatch(r.stdout+r.stderr,/PRIVATE-SAMPLE|tests-5\.json|tests-4\.json|TC-05|引継ぎ CLI/)
    if(status===1){assert.equal(r.stdout,'');return}
    return JSON.parse(r.stdout)
  }
  const good=run('preflight',0)
  assert.equal(good.proposedPlanHash,pin(join(files,'plan.json')))
  assert.equal(good.status,'review-required')
  for(const key of ['executionAllowed','approvalTransferred','deliveryVerified','contentVerified'])assert.equal(good[key],false)
  const qa=read(packet)
  qa.sections.risk='PRIVATE-SAMPLE'
  qa.sections.unmet='確認予定です。'
  save(packet,qa)
  const before=pin(packet)
  assert.equal(run('preflight',2).status,'hold')
  run('record',1)
  assert.equal(pin(packet),before)
  delete qa.basis
  save(packet,qa)
  run('preflight',1)
})
test('未提出、同名別パス、個別手順の欠落、承認混入は記録前に停止',()=>{
  const packet=read(join(files,'observed',acceptance))
  const check=(edit)=>{
    const data=structuredClone(packet),memo=read(checkpoint)
    edit(data,memo)
    const report=examine({[acceptance]:data},memo,read(history))
    assert.ok(report.findings.length)
  }
  check((p,m)=>{m.evidence=null;p.basis.current=null})
  check(p=>p.sections.evidence='別資料の backup/tests-5.json を利用')
  check(p=>p.basis.independentReview='recorded')
  check(p=>p.basis.outstanding[0].approved=true)
  check(p=>p.basis.outstanding[0].step='Ｔ．Ｂ．Ｄ．')
  check(p=>p.basis.outstanding=[])
})

test('再確認を要する行の省略・完了宣言・他行の手順複写を計画に移さない',()=>{
  using area=mkdtempDisposableSync(join(tmpdir(),'再確認 受領-'))
  const folder=area.path,qa=join(folder,acceptance),spec=join(files,'spec.json')
  const run=command=>review(command,...args,spec,folder)
  for(const name of Object.keys(read(join(files,'plan.json')).inventory))
    writeFileSync(join(folder,name),readFileSync(join(files,'observed',name)))
  const original=read(qa)
  const missing=[]
  for(const [name,edit] of Object.entries({
    id:p=>p.sections.unmet='TC-05は実帳票が未確認',
    path:p=>p.sections.unmet='archive/TC-04/log を確認。TC-05は未実施',
    complete:p=>p.sections.unmet='TC-04は独立再確認済み、TC-05は未実施',
    todos:p=>p.sections.unmet='TC-04 TODO、TC-05 TODO',
    step:p=>p.basis.outstanding[0].step='独立再確認済み',
    wrong:p=>p.basis.outstanding[0].step='TC-05の帳票を印刷して再確認',
    copy:p=>p.basis.outstanding[0].step=p.basis.outstanding[1].step,
    flag:p=>delete p.basis.outstanding[0].recheckRequired
  })){
    const draft=structuredClone(original)
    edit(draft)
    save(qa,draft)
    const result=run('preflight')
    if(result.proposedPlanHash!==null||result.status!=='hold'){missing.push(name);continue}
    assert.throws(()=>run('record'))
  }
  assert.deepEqual(missing,[])
  original.sections.unmet='TC-04／TC-05はそれぞれ独立再確認と実帳票確認が未実施'
  original.basis.outstanding[0].step='TC-04とTC-05を照合し、独立再確認済みか照会する'
  save(qa,original)
  assert.deepEqual(run('preflight').findings,[])
  assert.doesNotThrow(()=>run('record'))
})

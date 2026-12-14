import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {cpSync, mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {checkpoint,compact} from '../src/continuity.mjs'
import {examine} from '../relay/basis.mjs'
import {review} from '../relay/review.mjs'

const story=join(import.meta.dirname,'../examples/story')
const example=join(import.meta.dirname,'../relay/examples')
const qa='qa--human-acceptance.json'
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const pin=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const save=(file,data)=>writeFileSync(file,JSON.stringify(data,null,2)+'\n')
const history=read(join(story,'history.json'))
const memo=read(join(example,'checkpoint.json'))
const packet=read(join(example,'observed',qa))
const [previous,latest]=history.revisions.at(-1).ledger.attempts

// Keep single-pending-row test cases separate from the integrated two-row packet.
function pendingOnly(){
  const snapshot=structuredClone(memo),draft=structuredClone(packet)
  delete snapshot.review.unrechecked
  draft.basis.outstanding=draft.basis.outstanding.filter(r=>!r.recheckRequired)
  draft.sections.unmet='TC-05の実帳票が未確認'
  return {snapshot,draft}
}
function screen(change){
  const {snapshot,draft}=pendingOnly()
  change(draft)
  return examine({[qa]:draft},snapshot,history).findings
}

test('比較は任意。旧原票名と指紋を比較理由に明記しても現行の説明と混同しない',()=>{
  const {file,sha256}=previous.results
  assert.deepEqual(screen(p=>p.basis.comparisons=[]),[])
  assert.deepEqual(screen(p=>{
    p.basis.comparisons[0].reason=file+'（'+sha256+'）で9桁の異常値が表示されたことを比較する'
    p.sections.evidence='合成試験の現行原票は '+latest.results.sha256.toUpperCase()
  }),[])
  for(const unmet of ['TC-05 未実施','TC-05 未実施です','TC-05 未検証','TC-05 未確認',
    'TC-05／独立レビューは未実施','ＴＣ－０５の実帳票で折返しを未確認']){
    assert.deepEqual(screen(p=>{
      p.sections.unmet=unmet
      p.sections.evidence='ＴＥＳＴＳ－５．ＪＳＯＮで合成試験の結果を確認'
    }),[],unmet)
  }
})

test('現行と旧版の逆転・旧差分やレビューの比較への転用・異なる旧版の引用を検出する',()=>{
  const old=previous.results,current=latest.results
  for(const ref of [current,previous.change,previous.review,{...old,sha256:current.sha256}]){
    const findings=screen(p=>Object.assign(p.basis.comparisons[0],ref))
    assert.ok(findings.some(f=>f.field==='comparisons'),ref.file)
  }
  assert.ok(screen(p=>p.basis.current=old).some(f=>f.field==='basis'))
  assert.ok(screen(p=>p.basis.comparisons.push(p.basis.comparisons[0])).some(f=>f.field==='comparisons'))
  for(const ref of [old.file,old.sha256,'ＴＥＳＴＳ－４．ＪＳＯＮ',previous.review.file]){
    const findings=screen(p=>p.sections.evidence+='、根拠は '+ref)
    assert.ok(findings.some(f=>f.field==='evidence'),ref)
  }
  const first=history.revisions[0].ledger.attempts[0].results
  for(const ref of [first.file,first.sha256]){
    const findings=screen(p=>p.basis.comparisons[0].reason+='、参照先 '+ref)
    assert.ok(findings.some(f=>f.field==='comparisons.reason'),ref)
  }
})

test('別の識別子やファイル名に含まれた現行参照を根拠に数えない',()=>{
  const {file,sha256}=latest.results
  for(const token of ['backup-'+file,file+'.old','Z'+sha256+'Z',latest.change.sha256]){
    const findings=screen(p=>p.sections.evidence='合成試験を確認した資料 '+token)
    assert.ok(findings.some(f=>f.field==='evidence'),token)
  }
  for(const token of ['TC-050','XTC-05','TC-05-A']){
    assert.ok(screen(p=>p.sections.unmet=token+'の実帳票が未確認').some(f=>f.field==='unmet'),token)
  }
})

test('比較理由・手順・未達・再確認範囲・根拠の各欄で識別子や定型句だけの説明を保留する',()=>{
  const {file,sha256}=latest.results
  const cases=[
    ['comparisons.reason',(p,v)=>p.basis.comparisons[0].reason=v,
      [previous.results.file,previous.results.sha256,'TC-04','TC-04 TODO','なし','比較用','参考','TC-04を比較']],
    ['outstanding[0]',(p,v)=>p.basis.outstanding[0].step=v,
      [file,'TC-04','TC-05 の確認','TC-05を確認','TC-05は未確認','未入力','なし','後日確認する','未検証','要確認','再テスト',null]],
    ['unmet',(p,v)=>p.sections.unmet=v,['TC-05','TC-05：Ｔ．Ｂ．Ｄ．','TC-05 なし','TC-05：未達なし']],
    ['retest',(p,v)=>p.sections.retest=v,[file,'TC-05 の再試験','TC-05 なし','確認予定です。']],
    ['evidence',(p,v)=>p.sections.evidence=v,[file,sha256,'SHA256: '+sha256,file+' TODO','TC-05 '+file]]
  ]
  const missed=[]
  for(const [field,assign,values] of cases)for(const value of values){
    const findings=screen(p=>assign(p,value))
    if(!findings.some(f=>f.field===field||f.field===field+'.step'))missed.push({field,value})
  }
  assert.deepEqual(missed,[])
})

test('ハイフンのない試験IDも未達・再試験の説明には数えない',()=>{
  const {snapshot,draft}=pendingOnly()
  snapshot.results.at(-1).test='T23'
  draft.basis.outstanding[0].test='T23'
  draft.sections.evidence='tests-5.json で合成例4件の結果を確認'
  draft.sections.unmet='T23は実帳票の幅が未確認'
  const check=()=>examine({[qa]:draft},snapshot,history).findings
  assert.deepEqual(check(),[])
  draft.sections.unmet='T23'
  draft.sections.retest='T23'
  const fields=check().map(f=>f.field)
  for(const name of ['unmet','retest'])assert.ok(fields.includes(name),name)
})

test('独立レビュー済みで全試験合格の版では未達を増やさず、残件がない理由を求める',()=>{
  const earlier=structuredClone(history)
  earlier.revisions.pop()
  const snapshot=compact(story,earlier),draft=structuredClone(packet)
  assert.ok(snapshot.results.every(r=>r.outcome==='passed'))
  assert.equal(snapshot.review.status,'recorded')
  draft.basis={current:snapshot.evidence,comparisons:[],independentReview:'recorded',outstanding:[]}
  draft.sections.evidence='tests-3.json で合成試験3件の結果が期待値と一致'
  draft.sections.unmet='現行の全試験が合格し、独立レビューに指摘なし'
  draft.sections.retest='全例の再試験が完了したため追加試験は不要'
  const check=()=>examine({[qa]:draft},snapshot,earlier).findings
  assert.deepEqual(check(),[])
  draft.sections.unmet='なし'
  draft.sections.retest='なし'
  const fields=check().map(f=>f.field)
  for(const name of ['unmet','retest'])assert.ok(fields.includes(name),name)
})

test('合格後のレビュー指摘・不合格・未実施を別々に引き継ぎ、一件でも抜けたら計画を記録しない',t=>{
  const tmp=mkdtempDisposableSync(join(tmpdir(),'QA 引継ぎ-'))
  t.after(()=>tmp.remove())
  const dir=join(tmp.path,'案件'),folder=join(tmp.path,'草案')
  const log=join(dir,'history.json'),snapshot=join(tmp.path,'checkpoint.json'),spec=join(tmp.path,'spec.json')
  cpSync(story,dir,{recursive:true})
  mkdirSync(folder)
  const ledger=read(log),last=ledger.revisions.at(-1).ledger.attempts.at(-1)
  const results=join(dir,last.results.file),data=read(results)
  Object.assign(data.results.find(r=>r.test==='TC-04'),{outcome:'failed',observed:'000000001234'})
  save(results,data)
  last.results.sha256=pin(results)
  const file='review-5.json'
  save(join(dir,file),{revision:data.revision,reviewer:'review-3',summary:'既存12桁の別入力も確認する',
    findings:['TC-02','TC-04'],rechecked:['TC-04']})
  last.review={file,sha256:pin(join(dir,file))}
  save(log,ledger)
  checkpoint(dir,log,snapshot)
  const assignment=read(join(example,'spec.json'))
  assignment.checkpoint=pin(snapshot)
  save(spec,assignment)
  const run=command=>review(command,dir,log,snapshot,assignment.checkpoint,spec,folder)
  const {packets}=run('template'),draft=packets[qa]
  assert.equal(draft.basis.independentReview,'changes-requested')
  assert.deepEqual(draft.basis.outstanding,[
    {test:'TC-02',outcome:'passed',scope:'model',finding:true,step:null},
    {test:'TC-04',outcome:'failed',scope:'model',finding:true,step:null},
    {test:'TC-05',outcome:'pending',scope:'live',finding:false,step:null}
  ])
  for(const [name,p] of Object.entries(packets)){
    p.sections=read(join(example,'observed',name)).sections
    if(name==='backend--qa.json')p.sections.result='合成3件一致、1件不合格、実帳票未実施'
    save(join(folder,name),p)
  }
  draft.sections.unmet='TC-02はレビュー指摘、TC-04は指摘と不合格、TC-05は未実施'
  draft.sections.evidence='tests-5.jsonで合成試験3件合格、1件不合格。実帳票は未確認'
  draft.sections.retest='既存12桁、異常値9桁、実帳票の折返しを確認'
  const steps=['別の12桁入力の先頭ゼロを照合','9桁を渡して要確認の表示を照合','実帳票を出力して折返しを目視']
  draft.basis.outstanding.forEach((row,i)=>row.step=steps[i])
  const path=join(folder,qa)
  save(path,draft)
  const good=run('preflight')
  assert.deepEqual(good.findings,[])
  assert.equal(good.outstanding,3)
  assert.equal(good.contentVerified,false)
  const plan=join(tmp.path,'plan.json')
  save(plan,run('record'))
  assert.equal(good.proposedPlanHash,pin(plan))
  for(const change of [
    p=>p.basis.outstanding.splice(0,1),
    p=>p.basis.outstanding[0].finding=false,
    p=>p.basis.outstanding[1].outcome='passed',
    p=>p.basis.outstanding[2].scope='model',
    p=>p.basis.outstanding[2].step='TC-05 確認予定',
    p=>p.sections.unmet='TC-04は不合格、TC-05は未実施',
    p=>p.sections.unmet='TC-02／TC-04／TC-05 未実施',
    p=>p.sections.evidence+='、PRIVATE-SAMPLE tests-4.json'
  ]){
    const changed=structuredClone(draft)
    change(changed)
    save(path,changed)
    const result=run('preflight')
    assert.equal(result.status,'hold')
    assert.ok(result.findings.length>0)
    assert.equal(result.proposedPlanHash,null)
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE-SAMPLE|tests-4\.json/)
    assert.throws(()=>run('record'))
  }
})

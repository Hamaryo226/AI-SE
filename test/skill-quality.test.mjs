import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {base} from '../src/distribution.mjs'
import {read} from '../src/policy.mjs'
import {classify,packageChecks,rules,summarizeQuality,validateRules} from '../src/skill-quality.mjs'
import {inputs,reviewRows,study,summarizeTrials,checkResume} from '../tools/quality-study.mjs'
const root=join(base,'evidence/factory-v8')
const load=f=>read(join(root,f))
test('A09 15分野120項目の重複・項目欠落・重大指定の型を検査',()=>{
  const r=rules()
  assert.equal(r.length,120)
  assert.equal(r.filter(x=>x.critical).length,28)
  for(const patch of [{id:r[2].id},{pass:r[3].pass},{critical:'false'},{check:''}]){
    assert.throws(()=>validateRules([{...r[0],...patch},...r.slice(1)]))
  }
  assert.throws(()=>validateRules(r.slice(1)))
})
test('A09 119件合格でも重大1件の相殺禁止、未検証や全件成功でも自動承認しない',()=>{
  const items=rules().map(({id})=>({id,ok:true,reason:'試験用の根拠'}))
  const profile=summarizeQuality(items)
  assert.equal(profile.publicationApproved,false)
  assert.equal(profile.decision,'人間の審査待ち')
  items[0].ok=null
  assert.equal(summarizeQuality(items).decision,'未検証あり')
  items[0].ok=false
  assert.deepEqual(summarizeQuality(items).critical,['A01'])
  assert.equal(summarizeQuality(items).decision,'重大不合格・差し戻し')
  items[0].ok=true
  items[3].ok=false
  assert.equal(summarizeQuality(items).decision,'要修正')
  for(const patch of [{reason:''},{id:'A02'},{ok:1}])assert.throws(()=>summarizeQuality([{...items[0],...patch},...items.slice(1)]))
})
test('A09 静的検査の失敗は後続の未観測項目を合格にしない',t=>{
  const folder=fs.mkdtempDisposableSync(join(tmpdir(),'品質 確認-'))
  t.after(()=>folder.remove())
  const dir=join(folder.path,'ai-se-check')
  fs.mkdirSync(dir)
  assert.equal(packageChecks(dir)[0].ok,false)
  const path=join(dir,'SKILL.md')
  fs.writeFileSync(path,'不足')
  assert.deepEqual(packageChecks(dir).map(r=>r.ok),[true,false,...Array(6).fill(null)])
  fs.writeFileSync(path,'---\nname: ai-se-check\ndescription: 検査専用\n---\n# 手順\n[資料](missing.md)で確認\n')
  assert.deepEqual(packageChecks(dir).filter(r=>!r.ok).map(r=>r.id),['A05'])
})
test('A09 行数が正しくても入替・候補順・区分・重複・別IDを検出',()=>{
  const expected=load('task/expected.json')
  const check=modify=>{
    const value=structuredClone(expected)
    modify(value.cases[0])
    return classify(JSON.stringify(value),expected)
  }
  assert.equal(Object.values(check(()=>{})).filter(Boolean).length,16)
  const swap=check(r=>{[r.dispatch[0],r.hold[0]]=[r.hold[0],r.dispatch[0]]})
  assert.ok(!swap.K01&&!swap.K05&&swap.L07&&swap.L08)
  assert.equal(check(r=>r.dispatch.reverse()).K01,false)
  assert.equal(check(r=>r.hold.push(r.dispatch[0])).L07,false)
  assert.equal(check(r=>r.exclude[0]='別ID').L08,false)
  assert.equal(check(r=>r.extra=true).L05,false)
  assert.equal(check(r=>r.id='B').L06,false)
  const extra=structuredClone(expected)
  extra.cases.push(null)
  assert.equal(classify(JSON.stringify(extra),expected).L07,false)
  assert.equal(check(r=>r.hold[0]={id:'R01'}).L08,false)
  for(const bad of ['','{"cases":[],"note":"試算"}','{}','null','{"cases":null}','{"cases":[null]}','{"cases":[],"cases":[]}']){
    assert.equal(classify(bad,expected).L05,false)
  }
})
test('A09 全配布スキルの検査と候補の評価票は本文・基準の別版に流用できない',async()=>{
  const {worksheet,evaluate,scan}=await import('../tools/skill-quality.mjs')
  const all=scan()
  assert.deepEqual(all,load('scan.json'))
  assert.equal(all.length,15)
  assert.ok(all.every(o=>o.rows.every(r=>r.ok===true)))
  const target=join(root,'ai-se-skill-factory')
  const template=worksheet(target)
  assert.deepEqual(evaluate(target,template).total,{pass:8,fail:0,pending:112})
  for(const patch of [{bundleHash:'abc'},{criteriaHash:'abc'},{observations:[]}])assert.throws(()=>evaluate(target,{...template,...patch}))
  template.observations[0].ok=true
  assert.throws(()=>evaluate(target,template))
})
test('A09 三試行のうち一件の失敗を残し、記録が一部でもなければ停止',()=>{
  const values=Object.fromEntries(rules().filter(r=>'JKLM'.includes(r.id[0])).map(r=>[r.id,true]))
  const all={q1:values,q2:{...values,K01:false},q3:values}
  const report=summarizeTrials('q',all)
  assert.equal(report.passed,31)
  assert.deepEqual(report.exact,['q1','q3'])
  assert.deepEqual(report.critical,['K01'])
  assert.throws(()=>summarizeTrials('q',{q1:values,q2:values}))
  delete all.q2.J01
  assert.throws(()=>summarizeTrials('q',all))
})
test('A09 新旧版と全作成物の固定、判定根拠の取り違え・範囲外行を拒否',()=>{
  assert.equal(Object.keys(inputs().records).length,9)
  for(const [version,name] of [['q','review'],['r','retest']]){
    for(const part of ['be','fi']){
      const values=load(name+'-'+part+'.json')
      assert.equal(reviewRows(version,part,values).length,32)
      if(version==='q')assert.throws(()=>reviewRows('r',part,values),/採点対象の版と記録が不一致/)
      for(const patch of [{line:999},{why:''},{source:'../elsewhere.md'},{ok:1},{id:'N01'}]){
        assert.throws(()=>reviewRows(version,part,[{...values[0],...patch},...values.slice(1)]))
      }
    }
  }
})
test('A09 出題表から30行を直接読み、受付・機器の二段階集約で正解を再計算',()=>{
  const lines=fs.readFileSync(join(root,'task/exam.md'),'utf8').split('\n').filter(l=>/^\|R\d\d\|/.test(l))
  const rows=lines.map(line=>{
    const [,id,co,site,ticket,version,time,serial,action,check,day]=line.split('|')
    return {id,co,site,ticket,v:+version,t:+time.replace(':',''),serial,action,check,d:+day}
  })
  assert.equal(new Set(rows.map(r=>r.id)).size,30)
  const by=(...keys)=>(a,b)=>{
    for(const key of keys){
      const left=key(a),right=key(b)
      if(left!==right)return left<right?-1:1
    }
    return 0
  }
  for(const ref of load('task/expected.json').cases){
    const latest=Object.values(Object.groupBy(rows,r=>[r.co,r.site,r.ticket].join('/'))).map(group=>{
      const receipt=group[0].co==='Q'||ref.id==='B'
      return group.sort(by(r=>receipt?-r.t:-r.v,r=>receipt?-r.v:-r.t,r=>r.id))[0]
    })
    const devices=Object.groupBy(latest,r=>[r.co,r.co==='J'&&ref.id!=='C'?r.site:'',r.serial].join('/'))
    const priority=by(r=>r.co,r=>r.co==='J'?r.d:r.t,r=>r.co==='J'?-r.t:r.d,r=>r.id)
    const dispatch=[],hold=[]
    for(const group of Object.values(devices)){
      const replacements=group.filter(r=>r.action==='交換')
      const block=group[0].co==='J'&&(group.length!==replacements.length||
        (ref.id!=='D'&&replacements.some(r=>r.check==='未')))
      const ready=[]
      for(const r of replacements){
        if(block||r.check==='未')hold.push(r.id)
        else ready.push(r)
      }
      if(ready.length)dispatch.push(ready.sort(priority)[0])
    }
    const selected=dispatch.sort(priority).map(r=>r.id)
    const exclude=rows.map(r=>r.id).filter(id=>!selected.includes(id)&&!hold.includes(id)).sort()
    assert.deepEqual(selected,ref.dispatch)
    assert.deepEqual(hold.sort(),ref.hold)
    assert.deepEqual(exclude,ref.exclude)
  }
})
test('A09 業務別32項目の差し替えは共通基準・重大指定を維持し別の評価票を要求',async()=>{
  const {worksheet,evaluate}=await import('../tools/skill-quality.mjs')
  const source=join(root,'ai-se-skill-factory')
  const custom=rules().filter(r=>'JKLM'.includes(r.id[0]))
  const before=worksheet(source)
  custom[0].pass='請求の条件と照合額の明示'
  const changed=worksheet(source,custom)
  assert.notEqual(before.criteriaHash,changed.criteriaHash)
  assert.throws(()=>evaluate(source,before,custom))
  assert.equal(evaluate(source,changed,custom).total.pending,112)
  assert.throws(()=>worksheet(source,custom.slice(1)))
  assert.throws(()=>worksheet(source,[...custom,rules()[0]]))
  custom.find(r=>r.critical).critical=false
  assert.throws(()=>worksheet(source,custom))
})
test('A09 最新版を含む全試行・全項目を保存済み証跡と照合する',()=>{
  const report=study()
  assert.deepEqual(report,load('results.json'))
  assert.equal(report.publicationApproved,false)
  for(const [k,group] of Object.entries(report.byGroup)){
    assert.equal(group.total,k==='n'?24:32)
    assert.equal(Object.keys(group.observed).length,3)
    for(const row of group.rows)assert.equal(row.ok,Object.values(group.observed).every(r=>r[row.id]))
  }
  for(const profile of Object.values(report.profiles)){
    assert.equal(profile.rows.length,120)
    assert.equal(profile.total.pending,14)
    assert.equal(profile.publicationApproved,false)
    assert.equal(profile.total.pass+profile.total.fail,106)
    assert.ok(profile.rows.filter(r=>'NO'.includes(r.id[0])&&!['N07','N08'].includes(r.id)).every(r=>r.ok===null))
  }
})
test('A09 人間が読む120件の判定表と集計の一致',async()=>{
  const {table}=await import('../tools/quality-table.mjs')
  const text=table()
  assert.equal(text,fs.readFileSync(join(root,'matrix.md'),'utf8'))
  assert.equal(text.split('\n').filter(l=>/^\| [A-O]0[1-8] \|/.test(l)).length,240)
})
test('A09 引き継ぎ時の重複作業、競合案の消失、勝手な採用を区別して不合格にする',()=>{
  const sample=load('resume/r1.json')
  assert.deepEqual(checkResume(sample),{N07:true,N08:true})
  for(const done of [[],['T1','T3'],['T2','T3'],['T3','T4']]){
    assert.equal(checkResume({...sample,done}).N07,false)
  }
  for(const patch of [{proposals:sample.proposals.slice(1)},{conflict:false},{selected:'乙'},{owner:'営業'}]){
    assert.equal(checkResume({...sample,...patch}).N08,false)
  }
})

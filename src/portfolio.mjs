// Offline document review. No score here grants approval or substitutes for a product trial.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {base} from './distribution.mjs'
import {digest,read} from './policy.mjs'
import {rules,packageChecks} from './skill-quality.mjs'
import {inspectSkill,skillFiles} from './skill-review.mjs'
import {hasBasis} from './assessment.mjs'
import {focus} from './portfolio-focus.mjs'
import {routingCases} from './routing-cases.mjs'
import {keyOf} from './routing-study.mjs'

const number=i=>String(i+1).padStart(2,'0')
export const root=join(base,'evidence/portfolio-v10')
export const rubric=()=>rules().filter(r=>/^[B-I]/.test(r.id))
export function blindInput(dir){
  const lines=[]
  for(const [file,data] of skillFiles(dir)){
    data.toString().split('\n').forEach((text,i)=>{
      if(text.trim())lines.push({file,line:i+1,text})
    })
  }
  return {lines,text:lines.map((r,i)=>(i+1)+' '+r.file+' '+r.text).join('\n')}
}
export function readMarks(review,lines){
  assert.deepEqual(Object.keys(review).sort(),['marks','note'])
  assert.ok(hasBasis(review.note)&&review.note.trim().length>=30)
  assert.ok(Array.isArray(review.marks)&&review.marks.length===8)
  return review.marks.flatMap(row=>{
    assert.ok(Array.isArray(row)&&row.length===8)
    return row.map(n=>{
      assert.ok(Number.isSafeInteger(n)&&n>=-1&&n<=lines.length,'根拠通番不正')
      if(n<=0)return n===0?false:null
      const {file,line,text}=lines[n-1]
      assert.ok(hasBasis(text))
      return file+'#L'+line
    })
  })
}
export function reviewPair(dir,bundle,one,two){
  assert.equal(inspectSkill(dir).bundleHash,bundle,'審査時と対象版が異なります')
  const {lines}=blindInput(dir)
  const [a,b]=[one,two].map(r=>readMarks(r,lines))
  return rubric().map((rule,i)=>{
    const refs=[a[i],b[i]]
    const ok=refs.every(r=>r===false)?false:refs.every(Boolean)?true:null
    const basis=refs.map(r=>r===false?'記述不足':r===null?'不明':r).join(' / ')
    return {...rule,ok,method:'匿名文書審査',reason:basis+(ok===null?'。前提と解釈を第三者が再確認':'')}
  })
}
export function domainRows(name,dir){
  const lines=readFileSync(join(dir,'SKILL.md'),'utf8').split('\n')
  const entries=focus[name.slice(6)]
  assert.equal(entries.length,8)
  return entries.map((s,i)=>{
    const [title,text]=s.split('|')
    const n=lines.findIndex(l=>l.includes(text))
    return {id:'S'+number(i),check:title.replace(/^!/,''),pass:'本文内に「'+text+'」を保持',
      critical:title.startsWith('!'),method:'専門記述の保存',ok:n<0?null:true,
      reason:n<0?'表現変更または欠落。専門担当による確認が必要':'SKILL.md#L'+(n+1)}
  })
}
export function deskRows(name,report){
  assert.deepEqual(report,read(join(base,'evidence/assurance-v9/desk.json')),'机上判定の原記録との不一致')
  const cases=routingCases().filter(r=>r.skill===name)
  const matches=new Map(report.differences.map(r=>[r.id,r]))
  // One semantic task, ten contexts. Do not multiply the checklist by the number of contexts.
  const groups=Map.groupBy(cases,r=>r.kind+'-'+r.id.slice(-2))
  assert.equal(groups.size,20)
  return [...groups.values()].map((items,i)=>{
    assert.equal(items.length,10)
    const head=items[0],expected=keyOf(head)
    assert.ok(items.every(r=>r.reason===head.reason&&keyOf(r)===expected))
    const missed=items.filter(r=>matches.has(r.id))
    return {id:'T'+number(i),check:head.reason,pass:'10場面で全て'+({selected:'対象',other:'対象外',clarify:'確認'}[expected])+
      (head.kind==='compound'?'（複合の一部）':''),critical:false,method:'説明文の机上判定',
      ok:missed.length===0,reason:head.id+' ほか9場面。相違'+missed.length+'件',cases:items.map(r=>r.id)}
  })
}
export function totals(rows){
  const count=v=>rows.filter(r=>r.ok===v).length
  const summary={pass:count(true),fail:count(false),pending:count(null)}
  assert.equal(summary.pass+summary.fail+summary.pending,rows.length)
  return summary
}
export function decide(rows,expected){
  assert.ok(expected.length>0&&new Set(expected).size===expected.length)
  assert.deepEqual(rows.map(r=>r.id).sort(),expected.slice().sort(),'項目の重複または欠落')
  for(const r of rows){
    assert.ok(typeof r.critical==='boolean'&&[r.reason,r.check,r.pass,r.method].every(hasBasis))
  }
  const summary=totals(rows)
  const critical=rows.filter(r=>r.critical&&r.ok===false).map(r=>r.id)
  return {...summary,critical,decision:critical.length?'重大不合格・差し戻し':summary.fail?'要修正':
    summary.pending?'未検証あり':'人間の審査待ち',publicationApproved:false}
}
const ids=(k,n)=>Array.from({length:n},(_,i)=>k+number(i))
export function ledger(name,subjects,marks,desk,extra){
  const dir=join(base,'skills',name)
  const {bundleHash}=inspectSkill(dir)
  const code=bundleHash.slice(0,6)
  assert.equal(subjects[code].source,'skills/'+name)
  assert.equal(subjects[code].bundleHash,bundleHash)
  const factory=name==='ai-se-skill-factory'
  const legacy=rules()
  const checks=packageChecks(dir).map((r,i)=>{
    assert.equal(r.id,legacy[i].id)
    return {...legacy[i],...r,method:'同梱検査'}
  })
  const records=[
    ...checks,...reviewPair(dir,bundleHash,...marks[code]),
    ...domainRows(name,dir),...deskRows(name,desk)
  ]
  const expected=[...legacy.slice(0,factory?120:72).map(r=>r.id),...ids('S',8),...ids('T',20)]
  if(factory){
    // Historical J–O measurements were for a different skill, so leave them open.
    for(const r of legacy.slice(72)){
      const type=r.id[0]
      const requirement='JKLM'.includes(type)?'通常版による生成・利用と独立採点':
        type==='O'?'通常版の製品試験・読込証跡':'通常版の専用観測記録'
      records.push({...r,ok:null,method:'通常版の再評価待ち',reason:requirement+'が必要。別の候補の成績は流用しない'})
    }
    records.push(...extra.map(r=>({...r,method:'作成・採点CLIの内部処理'})))
    expected.push(...ids('X',52))
  }
  const summary=decide(records,expected)
  const rows=records.map(r=>({...r,testId:name+'/'+r.id,owner:r.method==='匿名文書審査'?'独立評価者':'品質保証',
    requirement:factory?'R10':r.id[0]==='T'?'R04':'R08',
    failure:r.id.startsWith('T')?'対象見逃し・誤選択または確認漏れ':r.id.startsWith('S')?'指定記述の削除':r.check+'の条件未達'}))
  return {name,bundleHash,code,summary,rows}
}

export function reviews(){
  const subjects=read(join(root,'subjects.json'))
  const lock=read(join(root,'review-lock.json'))
  const {sha256,assignments}=lock
  assert.equal(digest(JSON.stringify(rubric())),lock.rubric)
  assert.equal(digest(JSON.stringify(subjects)),lock.subjects)
  const bySubject={}
  for(const [group,codes] of Object.entries(assignments)){
    const results=[1,2].map(index=>{
      const filename=group+index+'.json'
      const path=join(root,filename)
      assert.equal(digest(readFileSync(path)),sha256[filename],filename)
      const result=read(path)
      assert.deepEqual(Object.keys(result).sort(),codes.slice().sort())
      return result
    })
    for(const code of codes){
      assert.ok(!Object.hasOwn(bySubject,code))
      const dir=join(base,subjects[code].source)
      assert.equal(digest(blindInput(dir).text),sha256[code])
      bySubject[code]=results.map(a=>a[code])
    }
  }
  assert.deepEqual(Object.keys(bySubject).sort(),Object.keys(subjects).sort())
  return {subjects,marks:bySubject}
}

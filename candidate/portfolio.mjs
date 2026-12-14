import assert from 'node:assert/strict'
import {join} from 'node:path'
import fs from 'node:fs'
import {digest,parseJson} from '../src/policy.mjs'
import {rules,packageChecks} from '../src/skill-quality.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
import {rubric,blindInput,reviewPair,domainRows,deskRows,decide,totals,reviews,ledger} from '../src/portfolio.mjs'
import {factoryChecks} from '../tools/factory-checks.mjs'
import {desk} from '../tools/desk-routing.mjs'

export const root=import.meta.dirname
const original=join(root,'../skills')
const bundles=join(root,'second')
export const data=path=>parseJson(fs.readFileSync(join(root,path)))
export const subjects=fs.readdirSync(original).sort()
const factory='ai-se-skill-factory'
const hash=x=>digest(JSON.stringify(x))
export const sheet=rubric().map(r=>r.id+' '+r.pass).join('\n')
const revised=['ai-se-design','ai-se-migration',factory]
const incident='ai-se-incident'
function folder(name,round){
  assert.ok(['initial','second','third','fourth','final'].includes(round))
  if((round==='third'||round==='fourth')&&name===incident)return join(root,round,name)
  if(['third','fourth','final'].includes(round))return join(root,'bundles',name)
  return round==='initial'&&revised.includes(name)?join(root,'initial',name):join(bundles,name)
}
export function packet(name,round='initial'){
  assert.ok(subjects.includes(name))
  const dir=folder(name,round)
  const info=inspectSkill(dir)
  const text=blindInput(dir).text.replace(/0\.16\.1(?: 第[2345]稿)?/g,'【版番号あり】')
  assert.ok(text.includes('【版番号あり】'))
  return {name,bundle:info.bundleHash,code:info.bundleHash.slice(0,10),text,masked:digest(text)}
}
export function packets(){
  assert.equal(subjects.length,15)
  assert.deepEqual(fs.readdirSync(bundles).sort(),subjects)
  const files=subjects.map(name=>packet(name))
  assert.equal(new Set(files.map(f=>f.code)).size,15)
  return files
}
export function assignment(){
  const files=packets()
  const rest=files.filter(f=>f.name!==factory)
  const groups=[files.filter(f=>f.name===factory),rest.slice(0,7),rest.slice(7)]
  return {rubric:hash(rubric()),sheet:digest(sheet),groups:groups.map(g=>g.map(f=>f.code).sort()),
    files:files.map(({text,...rest})=>rest)}
}
export function exportReview(target){
  const {groups}=assignment()
  for(const [i,codes] of groups.entries()){
    const out=join(target,'group'+i)
    fs.mkdirSync(out)
    fs.writeFileSync(join(out,'rules.txt'),sheet,{flag:'wx'})
    for(const {text,code} of packets())if(codes.includes(code))
      fs.writeFileSync(join(out,code+'.txt'),text,{flag:'wx'})
  }
}
export function ballots(lock,get){
  assert.deepEqual(lock,assignment(),'対象版・採点基準の固定記録が一致しません')
  const result={}
  for(const [i,codes] of lock.groups.entries()){
    const pair=[1,2].map(k=>get('group'+i+'-'+k))
    for(const doc of pair)assert.deepEqual(Object.keys(doc).sort(),codes)
    for(const code of codes){
      assert.notEqual(pair[0][code].note,pair[1][code].note,'独立した総評が必要です')
      result[code]=pair.map(doc=>doc[code])
    }
  }
  return result
}
const sequence=(prefix,count)=>Array.from({length:count},(_,i)=>prefix+String(i+1).padStart(2,'0'))
const desc=path=>fs.readFileSync(join(path,'SKILL.md'),'utf8').split('\n')[2]
export function checkSkill(name,packetInfo,pair,history,extra,routing,round='initial'){
  const dir=folder(name,round)
  const catalog=rules()
  const isFactory=name===factory
  const rows=packageChecks(dir).map((r,i)=>({...catalog[i],...r,method:'候補の同梱検査'}))
  rows.push(...reviewPair(dir,packetInfo.bundle,...pair),...domainRows(name,dir))
  const same=desc(join(original,name))===desc(dir)
  const oldDesk=deskRows(name,routing)
  rows.push(...(same?oldDesk.map(r=>({...r,method:'同一説明文と原票の再照合'})):
    reroute(name,data('evidence/'+name+'.json'),oldDesk,round)))
  const expected=[...catalog.slice(0,isFactory?120:72).map(r=>r.id),...sequence('S',8),...sequence('T',20)]
  if(isFactory){
    for(const r of catalog.slice(72)){
      const type=r.id[0]
      const reason='JKLM'.includes(type)?'当該業務の生成物と利用結果の独立審査が必要':
        type==='N'?'資源計測または継続性の専用記録が必要':'6環境での製品・発動観測が必要'
      rows.push({...r,ok:null,method:'別課題の結果は転用しない',reason})
    }
    rows.push(...extra.map(r=>({...r,method:'0.15.0作成・採点CLIの再実行'})))
    expected.push(...sequence('X',52))
  }
  const summary=decide(rows,expected)
  assert.equal(history.name,name)
  assert.notEqual(history.bundleHash,packetInfo.bundle)
  const baseline=new Map(history.rows.map(r=>[r.id,r]))
  const details=rows.map(row=>{
    const prior=baseline.get(row.id)
    assert.equal(prior.critical,row.critical)
    return {...row,testId:prior.testId,requirement:prior.requirement,owner:prior.owner,
      failure:prior.failure,prior:prior.ok}
  })
  return {name,code:packetInfo.code,bundle:packetInfo.bundle,source:history.bundleHash,
    summary,details,regressed:details.filter(r=>r.prior===true&&r.ok!==true).map(r=>r.id),
    criticalPending:details.filter(r=>r.critical&&r.ok===null).map(r=>r.id),
    repaired:details.filter(r=>r.critical&&r.prior===false&&r.ok===true).map(r=>r.id)}
}

import {routingCases} from '../src/routing-cases.mjs'
import {keyOf} from '../src/routing-study.mjs'

export function prompts(name,round='final'){
  const order=routingCases().filter(r=>r.skill===name).map(r=>({...r,sort:digest('0.16.1/'+r.id)}))
    .sort((a,b)=>a.sort<b.sort?-1:1)
  assert.equal(order.length,200)
  const description=desc(folder(name,round))
  const text=description+'\n'+order.map((r,i)=>String(i+1)+' '+r.prompt).join('\n')
  return {text,order}
}
export function reroute(name,trial,reference,round='final'){
  const {text,order}=prompts(name,round)
  assert.equal(trial.promptHash,digest(text))
  const votes=trial.answers
  assert.equal(votes.length,2)
  for(const vote of votes)assert.match(vote,/^[YN?]{200}$/)
  const records=new Map(order.map((item,i)=>{
    const expected=({selected:'Y',other:'N',clarify:'?'})[keyOf(item)]
    assert.ok(expected)
    const responses=votes.map(v=>v[i]).join('')
    return [item.id,{index:i+1,expected,responses,ok:responses[0]===responses[1]?responses[0]===expected:null}]
  }))
  return reference.map(row=>{
    const observations=row.cases.map(id=>records.get(id))
    const {pass,fail,pending}=totals(observations)
    const ok=fail?false:pending?null:true
    return {...row,ok,observations,method:'説明文の独立再判定',reason:
      '10場面を2担当が机上判定。一致正答'+pass+'、一致誤答'+fail+'、不一致'+pending}
  })
}
export function revision(){
  return revised.map(name=>packet(name,'second'))
}
export function finalSet(round='final'){
  assert.deepEqual(fs.readdirSync(join(root,'bundles')).sort(),subjects)
  return subjects.map(name=>packet(name,round))
}
export function evaluate(round='final'){
  const lock=data('evidence/assignment.json')
  const marks=ballots(lock,k=>data('evidence/'+k+'.json'))
  if(round!=='initial'){
    const last=round!=='second'
    const updates=(last?finalSet('third'):revision()).map(({text,...rest})=>rest)
    assert.deepEqual(updates,data(last?'evidence/final.json':'evidence/revision.json'))
    const codes=updates.map(r=>r.code).sort()
    const judges=[1,2].map(n=>data('evidence/'+(last?'last':'review')+n+'.json'))
    for(const judge of judges)assert.deepEqual(Object.keys(judge).sort(),codes)
    for(const item of updates){
      assert.ok(!Object.hasOwn(marks,item.code)||last&&lock.files[subjects.indexOf(item.name)].bundle===item.bundle)
      marks[item.code]=judges.map(j=>j[item.code])
      assert.notEqual(marks[item.code][0].note,marks[item.code][1].note)
      lock.files[subjects.indexOf(item.name)]=item
    }
  }
  if(round==='fourth'||round==='final'){
    const stem=round==='fourth'?'incident':'corrected'
    const {text,...info}=packet(incident,round)
    assert.deepEqual(info,data('evidence/'+stem+'.json'))
    assert.ok(!Object.hasOwn(marks,info.code))
    const pair=[1,2].map(n=>data('evidence/'+stem+n+'.json'))
    for(const judge of pair)assert.deepEqual(Object.keys(judge),[info.code])
    marks[info.code]=pair.map(j=>j[info.code])
    assert.notEqual(marks[info.code][0].note,marks[info.code][1].note)
    lock.files[subjects.indexOf(incident)]=info
  }
  const source=reviews(),extra=factoryChecks(),routing=desk()
  const items=lock.files.map(f=>{
    const prior=ledger(f.name,source.subjects,source.marks,routing,extra)
    return checkSkill(f.name,f,marks[f.code],prior,extra,routing,round)
  })
  const all=items.flatMap(r=>r.details)
  assert.equal(all.length,1600)
  assert.equal(new Set(all.map(r=>r.testId)).size,1600)
  const document=all.filter(r=>/^[B-I]/.test(r.id))
  const severe=rows=>rows.filter(r=>r.critical&&r.ok===false).length
  const previous=all.map(r=>({...r,ok:r.prior}))
  assert.deepEqual(totals(previous),{pass:811,fail:672,pending:117})
  assert.equal(severe(previous),125)
  const summary={
    version:'0.16.1',subject:'隔離候補15本',comparedWith:'0.15.0',total:totals(all),critical:severe(all),
    criticalPending:all.filter(r=>r.critical&&r.ok===null).length,
    document:totals(document),factory:items.find(r=>r.name===factory).summary,
    repaired:items.reduce((n,item)=>n+item.repaired.length,0),
    regressed:items.reduce((n,item)=>n+item.regressed.length,0),
    groups:Object.fromEntries([...Map.groupBy(all,r=>r.method)].map(([k,rows])=>[k,totals(rows)])),
    candidates:items.map(({details,...info})=>info),
    publicationApproved:false,humanAcceptance:'未判定'
  }
  return {summary,items}
}

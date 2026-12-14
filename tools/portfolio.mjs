// Reconstruct the v0.10 review ledger from frozen observations and the current distribution.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {reviews,ledger,totals,reviewPair,root} from '../src/portfolio.mjs'
import {factoryChecks} from './factory-checks.mjs'
import {desk} from './desk-routing.mjs'
import {rules} from '../src/skill-quality.mjs'

// v0.10.0 is the baseline of this review. New releases need separate product evidence.
const release='0.10.0'
const fileHash=p=>digest(readFileSync(join(base,p)))
export function portfolio(){
  const {marks,subjects}=reviews(),current=desk(),extra=factoryChecks()
  assert.deepEqual(current,read(join(base,'evidence/assurance-v9/desk.json')))
  const list=current.rows.map(({skill})=>ledger(skill,subjects,marks,current,extra))
  const all=list.flatMap(o=>o.rows)
  assert.equal(list.length,15)
  assert.equal(all.length,1600)
  assert.equal(new Set(all.map(r=>r.testId)).size,all.length)
  const summary=list.map(({name,bundleHash,code,summary})=>({name,bundleHash,code,...summary}))
  const criteria=rules().map(r=>r.id)
  const mapping=list.find(x=>x.name==='ai-se-skill-factory').rows.filter(r=>criteria.includes(r.id)).map(r=>[r.id,r.testId])
  assert.equal(mapping.length,120)
  const pilot=Object.entries(subjects).filter(([,s])=>s.source.startsWith('evidence/')).map(([code,{source,bundleHash}])=>{
    const name=source.split('/').at(-1)
    const previous=list.find(r=>r.name===name)
    const revised=reviewPair(join(base,source),bundleHash,...marks[code])
    const initial=previous.rows.filter(r=>r.method==='匿名文書審査')
    return {name,normalCode:previous.code,candidateCode:code,normal:totals(initial),candidate:totals(revised),
      improved:revised.filter((r,i)=>r.ok===true&&initial[i].ok===false).map(r=>r.id),
      regressed:revised.filter((r,i)=>r.ok===false&&initial[i].ok===true).map(r=>r.id),
      reserved:revised.filter((r,i)=>r.ok===null||initial[i].ok===null).map(r=>r.id),
      notes:marks[code].map(row=>row.note)}
  })
  const outstanding=list.flatMap(({name,rows})=>rows.filter(r=>r.ok===null&&r.method==='匿名文書審査')
    .map(({id,reason})=>({name,id,reason})))
  const counts=Object.fromEntries([...Map.groupBy(all,r=>r.method)].map(([k,v])=>[k,totals(v)]))
  const runtime=Object.fromEntries(['src/factory.mjs','src/skill-review.mjs','src/portfolio-focus.mjs','src/portfolio.mjs',
    'tools/factory-checks.mjs','tools/portfolio.mjs','evidence/portfolio-v10/review-lock.json','examples/candidate.json']
    .map(p=>[p,fileHash(p)]))
  const authority=read(join(root,'discovery.json'))
  assert.equal(authority.release,release)
  assert.equal(authority.hookRuntime,fileHash('src/hook.mjs'))
  assert.equal(authority.policyRuntime,fileHash('src/policy.mjs'))
  assert.equal(authority.trials.length,3)
  assert.equal(authority.discovered,true)
  for(const t of authority.trials){
    assert.ok(t.discoveryOk===true&&t.complete===true)
    assert.deepEqual(t.skills,list.map(r=>r.name))
  }
  const total=totals(all),critical=summary.reduce((n,s)=>n+s.critical.length,0)
  return {release,scope:'通常版単体の記載・静的検査・机上判定・補助処理。製品上の業務完了率は未測定。',
    total,critical,counts,summary,pilot,outstanding,
    mapping:Object.fromEntries(mapping),runtime,decision:critical?'重大不合格・差し戻し':
      total.fail?'要修正':total.pending?'未検証あり':'人間の審査待ち',publicationApproved:false,
    files:list.map(({name,rows})=>({name,rows}))}
}
if(import.meta.main){
  const [mode='summary',name,...rest]=process.argv.slice(2)
  const {files,...summary}=portfolio()
  let out
  if(!rest.length){
    if(mode==='summary'&&!name)out=summary
    if(mode==='full'&&!name)out={...summary,files}
    if(mode==='skill'&&name)out={...summary.summary.find(x=>x.name===name),rows:files.find(x=>x.name===name)?.rows}
  }
  if(!out||mode==='skill'&&!out.rows)throw Error('portfolio.mjs [summary | full | skill ai-se-NAME]')
  console.log(JSON.stringify(out,null,2))
}

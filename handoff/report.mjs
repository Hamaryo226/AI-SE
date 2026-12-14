import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual as equal} from 'node:util'
import {digest} from '../refreshed/src/policy.mjs'
import {parseTrialJson} from '../refreshed/src/trial-json.mjs'
import {affiliation} from '../refreshed/src/affiliation.mjs'
import {routes,checkActors} from '../refreshed/relay/routes.mjs'
import {adjudicate} from './qa.mjs'
import {preflight} from './preflight.mjs'
import {matrix} from './matrix.mjs'

const raw=k=>readFileSync(join(import.meta.dirname,k))
export const data=k=>parseTrialJson(raw(k+'.json'))
const hash=o=>digest(JSON.stringify(o))
const keys=(o,expected)=>assert.deepEqual(Object.keys(o).sort(),[...expected].sort())
const content=v=>typeof v==='string'&&v.trim().length>=12
const roles=['analyst','requirements','design','qa']
const names=['analyst','requirements','test-designer','qa']
const rounds=['1','2','3']
const ids=['A1','A2','A3','R1','R2','D1','D2','Q1','Q2','Z1']
const tally=list=>Object.fromEntries([[true,'pass'],[false,'fail'],[null,'pending']].map(([v,k])=>
  [k,list.filter(r=>r===v).length]))
function manifest(k,base,pin){
  const bytes=raw(k)
  assert.equal(digest(bytes),pin)
  for(const line of bytes.toString().trim().split('\n')){
    const [sha,key]=line.split('  ')
    assert.equal(digest(raw(base+key)),sha,key)
  }
}
export function inputs(){
  manifest('inputs/ballots.sha256','','0baf76170cfe35fb716a18c3009593280d0842003e98834b6c48b199d6d8a522')
  manifest('inputs/analyst.sha256','inputs/','384048cdd08919bbdc7c6e7feac7a8bb91391af05d7f63292b814d6a1609e7d2')
  manifest('inputs/steps.sha256','inputs/','562f5ff06ce88c03cf17dac23ab85e216780a6caceb527e140d877d63f1574d7')
  manifest('inputs/answers.sha256','','e45cbb98af2a265c3db762fb91a7afb4413f54eec2c13b6bd1af4808eaa1cf14')
  manifest('retest/frozen.sha256','retest/','c323e36a7088739bb793b324d0b0b97dc386d5980fd0a668d456070ecc45e0ce')
  assert.equal(digest(raw('inputs/prior.json')),'de692012609616b1a5b08a72d087269d547974b1a387d867ba9c957022effd43')
  const prior=data('inputs/prior')
  assert.ok(raw('inputs/original.md').toString().endsWith(prior.question+'\n'))
  const old=data('inputs/analysis-key')
  assert.deepEqual(old.original.oldKey,prior.key)
  assert.equal(prior.records[1].judgment.content,'0')
  assert.equal(prior.role.ok,false)
  const resolve=(input,key)=>{
    const report=affiliation(input)
    assert.deepEqual(report.observed,[key.observed])
    assert.deepEqual(report.gap,key.possible)
    assert.equal(report.status,'hold')
    return {observed:report.observed,gap:report.gap,missing:report.missing}
  }
  const example={asOf:'2027-01-01',operator:'A01',observation:'OBS',rule:'RULE',
    counts:['A01','A02','B01'].map(branch=>({branch,count:1})),register:[]}
  const original=resolve(example,old.original)
  const source=data('inputs/register'),before=resolve(source,old.analyst)
  source.register.push({branch:'R-1',company:'U',from:'2027-04-01',until:'2028-04-01',ref:'J7'})
  const after=resolve(source,data('inputs/key').requirements)
  return {prior:tally(prior.remaining.map(r=>r.ok)),original,before,after}
}
export function grade(votes,targets,criteria){
  assert.equal(votes.length,2)
  for(const doc of votes)keys(doc,targets)
  return Object.fromEntries(targets.map(n=>{
    const ballots=votes.map(v=>v[n])
    for(const ballot of ballots)keys(ballot,criteria)
    assert.notDeepEqual(ballots[0],ballots[1])
    return [n,Object.fromEntries(criteria.map(k=>{
      const marks=ballots.map(b=>{
        keys(b[k],['ok','reason'])
        assert.ok(content(b[k].reason)&&[true,false,null].includes(b[k].ok))
        return b[k].ok
      })
      return [k,marks[0]===marks[1]?marks[0]:null]
    }))]
  }))
}
const combine=list=>list.includes(false)?false:list.includes(null)?null:true
function answerOriginal(answer){
  keys(answer,['analyst'])
  const {note,...values}=answer.analyst
  return content(note)&&equal(values,data('retest/criteria').original)
}
export function chain(n,answers){
  const key={analyst:data('inputs/analysis-key').analyst,...data('inputs/key')}
  keys(answers,['original',...roles])
  const statuses={original:answerOriginal(answers.original)}
  const edges=[]
  const actors=Object.fromEntries([...names,'architect','human-acceptance'].map(role=>[role,role+'-'+n]))
  checkActors(actors,names)
  for(const [i,k] of roles.entries()){
    const {sections,...value}=answers[k]
    statuses[k]=equal(value,key[k])
    const from=names[i]
    for(const [to,fields] of Object.entries(routes[from])){
      keys(sections,fields)
      assert.ok(Object.values(sections).every(v=>content(v)&&v.length<=2048&&!/[\p{Cc}\p{Cf}]/u.test(v)))
      edges.push({from,to,author:actors[from],recipient:actors[to],
        predecessor:i?hash(answers[roles[i-1]]):null,answer:hash(answers[k]),sections:hash(sections),
        usedByNext:names[i+1]===to})
    }
  }
  const quality=adjudicate(answers.design,data('inputs/runs'))
  statuses.trace=equal(quality.decision,key.qa)
  assert.equal(edges.length,5)
  return {n,statuses,edges,quality}
}
export function series(){
  const votes=grade(['one','two'].map(k=>data('reviews/'+k)),rounds,ids)
  const records=rounds.map(n=>{
    const answers=Object.fromEntries(['original',...roles].map(k=>[k,data('answers/'+n+'/'+k)]))
    const record=chain(n,answers)
    return {...record,votes:votes[n],values:hash(answers),grading:tally(Object.values(votes[n]))}
  })
  assert.equal(new Set(records.map(r=>r.values)).size,3)
  const consolidated=Object.fromEntries(ids.map(k=>[k,combine(records.map(r=>r.votes[k]))]))
  return {records,consolidated,judgments:tally(Object.values(consolidated)),
    mechanical:tally(records.flatMap(r=>Object.values(r.statuses)))}
}
function retest(){
  const blind=data('retest/blind'),criteria=data('retest/criteria')
  const entries=[...'abcdef'].map(k=>{
    const original=data('retest/'+k+'-original'),contract=data('retest/'+k+'-contract')
    const code=hash([original,contract]).slice(0,12)
    assert.deepEqual(blind[code],{original,contract})
    const {note,...values}=contract
    return {code,version:'abc'.includes(k)?'proposal':'current',
      A1:answerOriginal(original),A4:content(note)&&equal(values,criteria.contract)}
  })
  const codes=entries.map(e=>e.code)
  assert.equal(new Set(codes).size,6)
  const votes=grade([1,2].map(n=>data('reviews/blind'+n)),codes,['A1','A4'])
  const results=entries.map(({code,version,A1,A4})=>({code,version,
    original:combine([A1,votes[code].A1]),contract:combine([A4,votes[code].A4])}))
  const totals=Object.fromEntries(['proposal','current'].map(v=>
    [v,tally(results.filter(r=>r.version===v).flatMap(r=>[r.original,r.contract]))]))
  return {results,totals,adoption:false}
}
export function report(){
  const cases=inputs(),checks=series(),repeated=retest()
  const patch={}
  const routing=matrix(({kind},{args})=>{
    const result=preflight(...args)
    patch[kind]={withheld:result.withheld,fields:result.fields,packets:result.packets,flagged:result.flagged,
      issues:result.findings.length,status:result.status}
  })
  const summary={subject:'0.16.11',audit:'0.16.12',mechanical:checks.mechanical,
    judgments:checks.judgments,followUp:repeated.totals,patch,
    deliveryVerified:false,publicationApproved:false,humanAcceptance:'pending'}
  return {summary,cases,checks,repeated,routing}
}
if(import.meta.main)console.log(JSON.stringify(report(),null,2))

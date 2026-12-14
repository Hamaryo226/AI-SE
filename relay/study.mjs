// Retrospective desktop study, without invoking products or changing answers.
import assert from 'node:assert/strict'
import {isDeepStrictEqual as same} from 'node:util'
import {join} from 'node:path'
import {digest,controlBytes} from '../preview/src/policy.mjs'
import {parseTrialJson} from '../preview/src/trial-json.mjs'
import {routes} from './routes.mjs'
const root=import.meta.dirname
const body=p=>controlBytes(join(root,p))
const read=p=>parseTrialJson(body(p))
const code=x=>digest(JSON.stringify(x)).slice(0,12)
const text=x=>typeof x==='string'&&x.trim().length>0&&x.isWellFormed()
const exact=(value,keys)=>{
  assert.ok(value&&typeof value==='object'&&!Array.isArray(value))
  assert.deepEqual(Object.keys(value).sort(),[...keys].sort())
}
export function inputs(){
  assert.equal(digest(body('frozen.json')),'3de6ad56067bb8997889c1d1071df82a9d3e88158ea16853addeb10726941eda')
  assert.equal(digest(body('rubric.md')),'484977402ed98b7d25eda16cc29baab2b869a54a9bc3e17b2bdd051bb5e423b7')
  const pins=read('frozen.json'),cases=read('cases.json'),key=read('key.json')
  const roles=Object.keys(routes)
  assert.equal(roles.length,24)
  exact(pins,['relay/cases.json','relay/instruction.md','relay/key.json',...roles.map(role=>'preview/roles/ai-se-'+role+'.md')])
  for(const [k,pin] of Object.entries(pins))assert.equal(digest(body('../'+k)),pin)
  for(const item of [cases,key])exact(item,roles)
  const answers=['a','b','c'].map(trial=>read('evidence/answer-'+trial+'.json'))
  for(const answer of answers)exact(answer,roles)
  assert.equal(new Set(answers.map(code)).size,3,'回答一式の重複')
  const blind={}
  const valid=list=>Array.isArray(list)&&list.length&&list.every(x=>Number.isSafeInteger(x)||text(x))
  for(const role of roles){
    const k=key[role]
    exact(k,['value','reason','risk','critical'])
    assert.ok(valid(k.value)&&text(k.reason)&&text(k.risk)&&typeof k.critical==='boolean')
    const rows=answers.map(a=>a[role]).map(answer=>{
      exact(answer,['value','note','handoff'])
      assert.ok(valid(answer.value)&&text(answer.note)&&text(answer.handoff))
      return [code([role,answer]),answer]
    })
    assert.equal(new Set(rows.map(([id])=>id)).size,3,'同一回答の反復を別件にしない '+role)
    blind[role]=Object.fromEntries(rows.sort(([a],[b])=>a<b?-1:1))
  }
  return {blind,key}
}
export function assess(blind,key,reviews){
  exact(blind,Object.keys(routes))
  exact(key,Object.keys(routes))
  const ids=Object.values(blind).flatMap(group=>Object.keys(group))
  assert.equal(ids.length,72)
  assert.equal(new Set(ids).size,72)
  assert.equal(reviews.length,2)
  for(const review of reviews){
    exact(review,ids)
    for(const item of Object.values(review)){
      exact(item,['reasoning','handoff','why'])
      assert.ok(text(item.why)&&['ok','fail','hold'].includes(item.reasoning)&&
        ['ok','fail','hold'].includes(item.handoff))
    }
  }
  const verdict=values=>values.includes('fail')?'fail':values.includes('hold')?'hold':'ok'
  const items=[]
  for(const [role,answers] of Object.entries(blind)){
    assert.equal(Object.keys(answers).length,3)
    const trials=Object.entries(answers).map(([id,answer])=>{
      assert.equal(id,code([role,answer]))
      const value=same(answer.value,key[role].value)?'ok':'fail'
      const [first,second]=reviews.map(r=>r[id])
      const reasoning=verdict([first.reasoning,second.reasoning])
      const handoff=verdict([first.handoff,second.handoff])
      return {id,value,reasoning,handoff,disagree:first.reasoning!==second.reasoning||first.handoff!==second.handoff,
        result:verdict([value,reasoning,handoff])}
    })
    items.push({role,critical:key[role].critical,result:verdict(trials.map(t=>t.result)),trials})
  }
  const all=items.flatMap(r=>r.trials)
  const count=rows=>Object.fromEntries(['ok','fail','hold'].map(s=>[s,rows.filter(r=>r.result===s).length]))
  return {roles:count(items),critical:count(items.filter(r=>r.critical)),trials:count(all),
    exactValues:all.filter(t=>t.value==='ok').length,disagreements:all.filter(t=>t.disagree).length,
    acceptance:'pending',productsTested:0,items}
}
export function report(){
  const {blind,key}=inputs()
  assert.deepEqual(blind,read('evidence/blind.json'))
  const reviews=[1,2].map(n=>read('evidence/judge-'+n+'.json'))
  assert.notDeepEqual(reviews[0],reviews[1],'重複した審査記録')
  return assess(blind,key,reviews)
}
if(import.meta.main){
  const cmd=process.argv[2]
  assert.ok(['blind','report'].includes(cmd))
  console.log(JSON.stringify(cmd==='blind'?inputs().blind:report(),null,2))
}

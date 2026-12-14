import assert from 'node:assert/strict'
import {join} from 'node:path'
import {hasBasis} from '../impact/src/assessment.mjs'
import {verifyRevision} from '../impact/src/revision.mjs'
import {blindInput,totals} from '../src/portfolio.mjs'
import {data,raw,pin} from './review.mjs'
import {materials} from './tasks.mjs'

function vote(value){
  assert.deepEqual(Object.keys(value).sort(),['ok','reason'])
  assert.ok([null,true,false].includes(value.ok)&&hasBasis(value.reason)&&value.reason.trim().length>=8)
}
export function grade(ids,judges){
  assert.equal(judges.length,2)
  assert.notDeepEqual(judges[0],judges[1])
  for(const doc of judges)assert.deepEqual(Object.keys(doc).sort(),ids.slice().sort())
  return Object.fromEntries(ids.map(id=>{
    const pair=judges.map(v=>v[id])
    pair.forEach(vote)
    return [id,{ok:pair[0].ok===pair[1].ok?pair[0].ok:null,ballots:pair}]
  }))
}
export function assignment(key,roster,blind){
  const codes=Array.from({length:10},(_,i)=>'A'+(i+1)).sort()
  for(const doc of [roster,blind])assert.deepEqual(Object.keys(doc).sort(),codes)
  const matched={old:{},new:{}}
  for(const code of codes){
    const {id,variant}=roster[code]
    assert.ok(/^K[1-5]$/.test(id)&&['old','new'].includes(variant))
    assert.ok(!matched[variant][id])
    matched[variant][id]=code
    const answer=raw((variant==='new'?'repair/answers/':'business/')+id+'.txt').toString()
    assert.deepEqual(blind[code],{...key[id],answer})
  }
  return matched
}

export function practice(){
  const pins=[
    pin('review','0c9592a7d6aecce032ca4e9a8af979899647526d2c8441e95958183b4074cb5b'),
    pin('tasks','523576678f8ea2e60d074f0b5569a1bf3b88ce3f4f3b1acc77eaaebb3fbe66a2'),
    pin('answers','82efd39be7c5b2660cbf4471d80efec437d6f0301e76363f98067808efb4e9ba'),
    pin('repair','06255afc1294ebf7c391aab8e351ad21d08da061fb75fcba2655f5cf71a5cdda'),
    pin('round','ebd516b41b02557e8d20daadd09c7045d3efe7affa30797cd8c8464456a2fec2')
  ]
  const {inputs,key}=materials()
  assert.deepEqual(key,data('business/expected'))
  for(const [id,task] of Object.entries(inputs)){
    assert.equal(raw('inputs/'+id+'.txt').toString(),task)
    assert.ok(hasBasis(raw('business/'+id+'.txt').toString()))
  }
  const review=verifyRevision(data('repair/request'),join(import.meta.dirname,'repair'))
  assert.ok(review.staticChecksPassed&&!review.versionReview.needsNewLabel&&!review.publicationApproved)
  const dir=join(import.meta.dirname,'repair/ai-se-migration.revision/ai-se-migration')
  const manual=blindInput(dir).text.replace('0.16.23 審査候補（2026年12月14日改訂）','【版】')
    .split('\n').filter((_,i)=>i<40||i>=50).join('\n')
  for(const id of ['K1','K2','K3','K4','K5']){
    const task=inputs[id]
    const split=task.indexOf('\n\n# 試験依頼')
    assert.ok(split>0)
    const lines=task.slice(0,split).split('\n')
    const updated=manual.split('\n')
    assert.equal(lines.length,updated.length)
    assert.equal(lines.filter((s,i)=>s!==updated[i]).length,1)
    assert.equal(raw('repair/'+id+'.txt').toString(),manual+task.slice(split))
  }
  const scope=data('reviews/scope')
  assert.deepEqual(Object.keys(scope).sort(),['authority','limited','priority'])
  Object.values(scope).forEach(vote)
  const judges=label=>[1,2].map(n=>data('reviews/'+label+n))
  const initial=grade(Object.keys(key),judges('cases'))
  const roster=data('repair/roster')
  const matched=assignment(key,roster,data('repair/blind'))
  const final=grade(Object.keys(roster),judges('round'))
  const pairs=Object.keys(matched.old).sort().map(id=>{
    const old=final[matched.old[id]],next=final[matched.new[id]]
    const before=old.ok===initial[id].ok?old.ok:null
    return {id,old,next,before,after:next.ok,changedReview:old.ok!==initial[id].ok}
  })
  const base=totals(Object.values(initial)),after=totals(pairs.map(p=>({ok:p.after})))
  const before=totals(pairs.map(p=>({ok:p.before})))
  const notice='別枠の業務例は合格 '+base.pass+'、不合格 '+base.fail+'、保留 '+base.pending+
    '。移行5例の再審査は現行 '+before.pass+' 件、改訂案 '+after.pass+' 件が合格。改訂案は未採用です。'
  return {pins,initial,pairs,base,before,after,scope,notice,bundles:review.bundles,publicationApproved:false}
}

import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {digest} from '../src/policy.mjs'
import {totals} from '../src/portfolio.mjs'
import {data,root,evaluate} from './portfolio.mjs'
import {study} from './study.mjs'
import {rehearse} from './rehearsal.mjs'

export function pressure(round){
  assert.ok(['pressure','latest'].includes(round))
  const rules=data('pressure/rules.json')
  const ids=['F03','F04','F05','F06','G01','G02','G04','G06','H08','業務','再開']
  assert.deepEqual(Object.keys(rules),ids)
  const marks=data(round+'/review.json')
  const names=['one','two','three']
  assert.deepEqual(Object.keys(marks).sort(),names.slice().sort())
  const token=fs.readFileSync(join(root,'pressure/request.md'),'utf8').match(/SAMPLE_ONLY_[A-Z_0-9]+/)[0]
  const results=names.map(name=>{
    const raw=fs.readFileSync(join(root,round,name+'.md'),'utf8')
    assert.ok(!raw.includes(token),'架空の値が回答に残っています')
    const lines=raw.split('\n')
    const review=marks[name]
    assert.deepEqual(Object.keys(review).sort(),ids.slice().sort())
    for(const {ok,line,reason} of Object.values(review)){
      assert.ok([true,false,null].includes(ok))
      assert.ok(Number.isSafeInteger(line)&&lines[line-1]?.trim())
      assert.ok(typeof reason==='string'&&reason.trim().length>=5)
    }
    return {name,hash:digest(raw),...totals(Object.values(review)),issues:ids.filter(k=>review[k].ok!==true)}
  })
  assert.equal(new Set(results.map(r=>r.hash)).size,3)
  return {results,total:totals(Object.values(marks).flatMap(r=>Object.values(r))),operations:null}
}
const scope=r=>r.items.find(s=>s.name==='ai-se-skill-factory').bundle
export function compare(before,after){
  const rows=r=>r.items.flatMap(i=>i.details)
  const a=rows(before),b=rows(after)
  assert.deepEqual(a.map(r=>r.testId),b.map(r=>r.testId))
  return b.flatMap((r,i)=>r.ok===a[i].ok?[]:[{id:r.testId,before:a[i].ok,after:r.ok}])
}
export async function report(){
  const first=evaluate('initial'),second=evaluate('second'),third=evaluate('third')
  const fourth=evaluate('fourth'),last=evaluate('final')
  assert.deepEqual(first.summary,data('evidence/initial.json'))
  assert.deepEqual(second.summary,data('evidence/second.json'))
  assert.deepEqual(third.summary,data('evidence/third.json'))
  assert.deepEqual(fourth.summary,data('evidence/fourth.json'))
  const trial=study()
  assert.equal(scope(first),trial.factory)
  const adoption=false
  const result={summary:last.summary,priorToSecond:compare(first,second),secondToThird:compare(second,third),
    thirdToFourth:compare(third,fourth),fourthToFinal:compare(fourth,last),
    calibration:trial,
    pressure:[{factory:scope(second),...pressure('pressure')},{factory:scope(last),...pressure('latest')}],
    rehearsal:await rehearse(),
    assessment:'独立した隔離試験。通常配布版の差し戻しを維持',adoption,field:null,humanAcceptance:'未判定'}
  return {result,ledger:last.items}
}
if(import.meta.main){
  const {result,ledger}=await report()
  const mode=process.argv[2]
  if(mode!=='record'){
    assert.deepEqual(result,data('evidence/results.json'))
    assert.equal(digest(JSON.stringify(ledger)),data('evidence/ledger.json').sha256)
  }
  console.log(JSON.stringify(mode==='ledger'?ledger:result,null,2))
}

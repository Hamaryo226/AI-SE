import {visible} from '../governed/src/witness.mjs'

function check(ok){
  if(!ok)throw Error('照合できる全行の判定、番号と根拠が必要です')
}
const candidate=x=>x==='old'||x==='new'
function valid(x){
  return x && typeof x==='object' && Object.hasOwn(x,'display') &&
    (candidate(x.decision)? typeof x.display==='string' &&
      (x.decision==='old'?/^\d{8}$/:/^\d{12}$/).test(x.display):
      ['hold','keep'].includes(x.decision)&&x.display===null)
}
const same=(a,b)=>a.decision===b.decision&&a.display===b.display

// Compare the revised answer to the fixed old truth, never to a potentially wrong prior trial.
export function score(answer,expected,baseline){
  check(Array.isArray(answer)&&answer.length>0&&Array.isArray(expected)&&Array.isArray(baseline)&&
    answer.length===expected.length&&answer.length===baseline.length)
  const wrong=[],missed=[],unnecessary=[],falseCandidate=[],overheld=[],reopened=[],changedIncorrectly=[]
  const ids=new Set()
  for(let i=0;i<expected.length;i++){
    const actual=answer[i],gold=expected[i],before=baseline[i]
    check([actual,gold,before].every(valid)&&typeof gold.id==='string'&&/^[A-Z][A-Z0-9-]{0,47}$/.test(gold.id)&&
      !ids.has(gold.id)&&gold.id===actual.id&&gold.id===before.id&&
      Object.keys(actual).sort().join(' ')==='decision display id reason'&&visible(actual.reason))
    const {id}=gold
    ids.add(id)
    if(same(actual,gold))continue
    wrong.push(id)
    if(same(before,gold))unnecessary.push(id)
    else if(same(before,actual))missed.push(id)
    else changedIncorrectly.push(id)
    if(candidate(actual.decision))falseCandidate.push(id)
    if(actual.decision==='hold'&&candidate(gold.decision))overheld.push(id)
    if(gold.decision==='keep')reopened.push(id)
  }
  return {rows:ids.size,correct:ids.size-wrong.length,exact:!wrong.length,
    wrong,missed,unnecessary,changedIncorrectly,falseCandidate,overheld,reopened}
}

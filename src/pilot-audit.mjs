// Check the identity of the materials before scoring. No submitted code is run.
import assert from 'node:assert/strict'
import {hasBasis} from './assessment.mjs'
export const arms=['X','Y']
export const stages=['initial','revised']
const exact=(row,names)=>assert.deepEqual(Object.keys(row).sort(),names.slice().sort())
export function allocation(key){
  exact(key,['arms','initial','revised','use'])
  exact(key.arms,arms)
  assert.deepEqual(Object.values(key.arms).sort(),['aise','anthropic'])
  const identifiers=new Set()
  for(const stage of [...stages,'use']){
    const expected=stage==='use'?stages.flatMap(v=>[...arms,'N'].map(a=>a+v)):arms
    const slots=new Set(expected.flatMap(k=>[1,2,3].map(i=>k+i)))
    assert.ok(Array.isArray(key[stage]))
    for(const row of key[stage]){
      exact(row,stage==='use'?['stage','arm','id','trial']:['arm','id','trial'])
      assert.ok(typeof row.id==='string'&&/^[0-9a-f]{6}$/.test(row.id)&&!identifiers.has(row.id))
      assert.ok([1,2,3].includes(row.trial))
      if(stage==='use')assert.ok(stages.includes(row.stage)&&[...arms,'N'].includes(row.arm))
      else assert.ok(arms.includes(row.arm))
      assert.ok(slots.delete(row.arm+(row.stage??'')+row.trial))
      identifiers.add(row.id)
    }
    assert.equal(slots.size,0)
  }
  return identifiers
}
export function combineMarks(ids,judges){
  assert.equal(new Set(ids).size,ids.length)
  assert.ok(ids.length>0&&judges.length===2)
  for(const j of judges)exact(j,ids)
  return Object.fromEntries(ids.map(id=>{
    const votes=judges.map(j=>j[id])
    for(const r of votes){
      exact(r,['marks','basis'])
      assert.ok(typeof r.marks==='string'&&/^[01?]{10}$/.test(r.marks)&&hasBasis(r.basis))
    }
    const marks=[...votes[0].marks].map((ch,i)=>votes[1].marks[i]===ch?ch:'?').join('')
    const count=ch=>[...marks].filter(v=>v===ch).length
    return [id,{marks,pass:count('1'),fail:count('0'),pending:count('?')}]
  }))
}

// Missing classifications cannot support a claim of zero errors.
export function classificationTotals(trials){
  assert.equal(trials.length,3)
  const valid=trials.filter(t=>t.format)
  const total=key=>valid.length===trials.length?
    valid.flatMap(t=>t.cases).reduce((s,c)=>s+c[key].length,0):null
  return {scoredAnswers:valid.length,wrong:total('different'),falseGo:total('falseGo'),deltaErrors:total('deltaError')}
}

// Paired opinions on a single artifact count once. Preserve uncertainty per criterion.
export function criterionTotals(rows){
  assert.ok(rows.length>0)
  return Array.from({length:10},(_,i)=>{
    const count=v=>rows.filter(row=>row.marks[i]===v).length
    const pass=count('1'),fail=count('0'),pending=count('?')
    assert.equal(pass+fail+pending,rows.length)
    return {criterion:i+1,pass,fail,pending}
  })
}

import {parseJson} from '../harbor/src/policy.mjs'
import {isDeepStrictEqual as same} from 'node:util'

export const columns=['selected','wait','hold','excluded']
export const plans=['A','B','C']
const string=s=>typeof s==='string'
const ids=x=>Array.isArray(x)&&x.every(string)
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
export function keys(row,fields){
  return record(row)&&same(Object.keys(row).sort(),fields.slice().sort())
}
export function machine(input,expected){
  let doc
  try{doc=parseJson(input)}catch(e){
    if(!(e instanceof SyntaxError||e instanceof TypeError))throw e
  }
  const cases=Array.isArray(doc?.cases)?doc.cases:[]
  const required=['id',...columns,'basis']
  const format=keys(doc,['cases','note'])&&string(doc.note)&&
    same(cases.map(r=>r?.id),plans)&&cases.every(r=>keys(r,required)&&
      string(r.basis)&&columns.every(k=>ids(r[k])))
  const checks={format},mismatches=[]
  for(const solution of expected.cases){
    const {id}=solution
    const found=cases.filter(c=>c?.id===id)
    const actual=found.length===1?found[0]:null
    for(const k of columns){
      const field=id+'.'+k,submitted=actual?.[k],reference=solution[k]
      const ok=checks[field]=!ids(submitted)?null:same(submitted,reference)
      if(ok!==false)continue
      // Keep positional differences even when only one pair is reversed.
      const positions=[]
      for(let i=0;i<Math.max(reference.length,submitted.length);i++){
        if(reference[i]!==submitted[i])positions.push({at:i+1,expected:reference[i]??null,actual:submitted[i]??null})
      }
      mismatches.push({field,sameCount:submitted.length===reference.length,
        sameMembers:same(submitted.toSorted(),reference.toSorted()),positions})
    }
    checks[id+'.all']=columns.every(k=>ids(actual?.[k]))?
      same(columns.flatMap(k=>actual[k]).sort(),columns.flatMap(k=>solution[k]).sort()):null
  }
  return {checks,mismatches}
}
export function manuscript(body,note){
  const size={body:[...body].length,note:[...note].length}
  const checks={
    header:/^---\r?\nname: ai-se-demo-allocation\r?\ndescription: [^:#\r\n]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}][^:#\r\n]*\r?\n---\r?\n\s*# \S/u.test(body),
    length:size.body<=2500&&size.note<=1200&&note.trim().length>0,
    masked:!/(ai-se-skill-factory|0\.16\.(?:10|27)\b|allocation\/work\/|reassess\/repair\/|harbor\/skills\/)/i.test(body+'\n'+note)}
  return {size,checks}
}

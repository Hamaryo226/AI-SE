// Pure comparison of partitions of a fixed population. Never reads files or invokes tools.
// The caller supplies independently verified membership; this does not verify the oracle.
const valid=value=>typeof value==='string'&&value.length>0&&value.trim()===value&&!/[\p{Cc}\p{Cf}]/u.test(value)
const requireValid=test=>{if(!test)throw Error('区分、行、条件の識別または網羅性を確認できません')}
const same=(a,b)=>a.size===b.size&&[...a.keys()].every(x=>b.has(x))
function index(cases,fields){
  requireValid(Array.isArray(cases)&&cases.length>=2)
  const index=new Map()
  for(const row of cases){
    requireValid(valid(row?.id)&&!index.has(row.id))
    const list=new Map()
    for(const field of fields){
      requireValid(Object.hasOwn(row,field)&&Array.isArray(row[field]))
      for(const id of row[field]){
        requireValid(valid(id)&&!list.has(id))
        list.set(id,field)
      }
    }
    requireValid(list.size>0&&(!index.size||same(list,index.values().next().value)))
    index.set(row.id,list)
  }
  return index
}
export function checkMovements(expected,actual,base,fields){
  requireValid(Array.isArray(fields)&&fields.length>1&&fields.every(valid)&&new Set(fields).size===fields.length)
  const want=index(expected,fields),got=index(actual,fields)
  requireValid(want.has(base)&&same(want,got)&&same(want.get(base),got.get(base)))
  const moves=[],errors=[]
  let checked=0
  for(const [condition,group] of want){
    if(condition===base)continue
    for(const [id,to] of group){
      const from=want.get(base).get(id),source=got.get(base).get(id),target=got.get(condition).get(id)
      const ok=from===source&&to===target
      const row={condition,id,from,to,source,target,ok}
      if(from!==to)moves.push(row)
      if(!ok)errors.push(row)
      checked++
    }
  }
  return {base,checked,moves,errors,ok:errors.length===0}
}

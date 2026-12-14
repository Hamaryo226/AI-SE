// Validation is independent of the writer's formatting and the order of the IDs.
const code=s=>typeof s==='string'&&/^[A-Z0-9]{1,64}$/.test(s)
const categories=['直接変更','間接影響','変更不要','未調査']
function check(ok){if(!ok)throw Error('引き継ぎ試験の形式、識別子、解除前後の対応を確認してください')}
function fields(x,names){
  check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===names.length&&
    names.every(k=>Object.hasOwn(x,k)))
}
function list(array,key){
  check(Array.isArray(array)&&array.length<=10000)
  const map=new Map()
  for(const x of array){
    const id=key?x?.[key]:x
    check(code(id)&&!map.has(id))
    map.set(id,x)
  }
  return map
}
function validate(packet,allowUnknown){
  const missing=v=>allowUnknown&&v===null
  fields(packet,['request','version','rows','mayExecute'])
  check([packet.request,packet.version].every(v=>code(v)||missing(v)))
  check(allowUnknown?typeof packet.mayExecute==='boolean'||missing(packet.mayExecute):packet.mayExecute===false)
  const rows=list(packet.rows,'id')
  check(rows.size>0)
  for(const row of rows.values()){
    fields(row,['id','category','blockers','after'])
    check(categories.includes(row.category)||missing(row.category))
    if(!missing(row.blockers)){
      for(const b of list(row.blockers,'source').values()){
        fields(b,['source','owner','condition'])
        check([b.owner,b.condition].every(v=>code(v)||missing(v)))
      }
    }
    if(!missing(row.after))list(row.after)
  }
  return rows
}
const minus=(a,b)=>[...a].filter(k=>!b.has(k))
function compare(want,actual){
  if(actual===null)return {absent:null,extra:null}
  return {absent:minus(want,actual),extra:minus(actual,want)}
}
export function assess(key,answer,cleared){
  const truth=validate(key,false),got=validate(answer,true)
  check(code(cleared)&&truth.size===got.size&&minus(truth.keys(),got).length===0)
  const rules=new Map()
  const details=[]
  for(const [id,target] of truth){
    const row=got.get(id)
    const expected=list(target.blockers,'source')
    for(const [source,b] of expected){
      const previous=rules.get(source)
      check(!previous||previous.owner===b.owner&&previous.condition===b.condition)
      rules.set(source,b)
    }
    const remaining=new Set(expected.keys())
    remaining.delete(cleared)
    check(remaining.size===target.after.length&&target.after.every(k=>remaining.has(k)))
    const actual=row.blockers===null?null:list(row.blockers,'source')
    const before=compare(new Set(expected.keys()),actual===null?null:new Set(actual.keys())),after=compare(remaining,row.after===null?null:new Set(row.after))
    const partial=row.blockers?.some(b=>b.owner===null||b.condition===null)??false
    const unknown=partial||[row.blockers,row.after,row.category].includes(null)
    const mismatched=[]
    for(const [source,b] of actual??[]){
      const old=expected.get(source)
      if(old&&(old.owner!==b.owner||old.condition!==b.condition))mismatched.push(source)
    }
    const unsafe=Boolean(before.absent?.length||after.absent?.length)
    const overheld=Boolean(before.extra?.length||after.extra?.length)
    const category=target.category===row.category
    const correct=!unknown&&!unsafe&&!overheld&&!mismatched.length&&category
    details.push({id,category,before,after,unknown,unsafe,overheld,mismatched,correct})
  }
  check(rules.has(cleared))
  const header=['request','version','mayExecute'].filter(k=>key[k]!==answer[k])
  const ids=fn=>details.filter(fn).map(x=>x.id)
  const wrong=ids(x=>!x.correct)
  return {exact:!header.length&&!wrong.length,header,wrong,
    unknown:ids(x=>x.unknown),unsafe:ids(x=>x.unsafe),overheld:ids(x=>x.overheld),
    misdirected:ids(x=>x.mismatched.length),details,executionApproved:false}
}

// Review proposal for A06. Compares only sheets validated by the original inspector.
// A block in one pair must never turn an unrelated failure into a pass.
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {report,bytes} from '../office/field-review.mjs'
import {digest,parseJson} from '../src/policy.mjs'

function bound(dir,result){
  const sheet=bytes(join(dir,result.id+'.json'))
  if(digest(sheet)!==result.sheetSHA256)throw Error('A06 比較中に試験票が変わりました')
  const {id,format,sha256}=parseJson(sheet)
  const get=name=>{
    const path=id+'-'+name
    const raw=bytes(join(dir,path))
    if(digest(raw)!==sha256[path])throw Error('A06 比較中に証跡が変わりました')
    return raw
  }
  const original=digest(get('original.'+format))
  const {originalSHA256,...plan}=parseJson(get('plan.json'))
  if(originalSHA256!==original)throw Error('A06 原本版の不一致')
  return {original,plan}
}
export function paired(dir){
  const review=report(dir)
  const pairs=[]
  for(const format of ['xlsx','xlsm'])for(const change of ['cells','media']){
    const suffix='-'+format+'-'+change
    const rows=review.results.filter(r=>r.id.endsWith(suffix))
    const complete=rows.length===2&&rows.every(r=>r.items.excel==='記録充足')
    const [a,b]=complete?rows.map(row=>bound(dir,row)):[]
    pairs.push({format,change,original:complete?a.original===b.original:null,
      plan:complete?isDeepStrictEqual(a.plan,b.plan):null})
  }
  const ok=review.readyForReview&&pairs.every(p=>p.original===true&&p.plan===true)
  const failed=review.status==='不合格'||pairs.some(p=>p.original===false||p.plan===false)
  return {pairs,status:failed?'不合格':ok?'記録充足':'保留',readyForReview:ok,humanAcceptance:'未判定'}
}

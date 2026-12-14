// A read-only model for the statement amendment exercise. No issue or retry operation.
import {digest} from '../governed/src/policy.mjs'

const hash = x => digest(JSON.stringify(x))
const token = x => typeof x==='string' && /^[A-Z][A-Z0-9-]{0,47}$/.test(x)
function check(ok){
  if(!ok)throw Error('入力の構造、対象版、時刻、識別子または法人別の対応を確認してください')
}
function exact(row,fields){
  const keys=fields.split(' ')
  check(row && typeof row==='object' && !Array.isArray(row) &&
    Object.keys(row).length===keys.length && keys.every(k=>Object.hasOwn(row,k)))
}
function instant(time){
  if(time===null)return null
  check(typeof time==='string')
  const m=/^([1-9]\d{3}-\d\d-\d\d)T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(time)
  check(m && m[3]!=='-00:00' && !/14:(?!00)/.test(m[3]))
  const day=Date.parse(m[1]), value=Date.parse(time)
  check(Number.isFinite(day) && new Date(day).toISOString().slice(0,10)===m[1] && Number.isFinite(value))
  return value
}
function validate(input){
  exact(input,'project request original notice rows')
  const {project,request,original,notice:n,rows}=input
  exact(n,'id project request from to tenant effectiveAt basis correction finalized')
  check([project,request,original,n.id,n.to].every(token) && n.project===project && n.request===request &&
    n.from===original && n.to!==original && ['A','B'].includes(n.tenant) &&
    [null,'issuedAt','acceptedAt'].includes(n.basis) && [null,'original','current'].includes(n.correction) &&
    [null,'preserve','review'].includes(n.finalized))
  const start=instant(n.effectiveAt)
  check(Array.isArray(rows) && rows.length>0 && rows.length<=10000)
  const ids=new Set(), old=new Set(), next=new Set()
  for(const row of rows){
    exact(row,'id tenant route state acceptedAt issuedAt originalAt legacy current')
    const {id,tenant,route,state,legacy,current}=row
    check(token(id) && !ids.has(id) && ['A','B'].includes(tenant) && ['statement','export'].includes(route) &&
      ['pending','correction','final','unknown'].includes(state))
    ids.add(id)
    for(const key of ['acceptedAt','issuedAt','originalAt'])instant(row[key])
    check(typeof current==='string' && /^\d{12}$/.test(current) && !next.has(tenant+current))
    next.add(tenant+current)
    if(legacy!==null){
      check(typeof legacy==='string' && /^\d{8}$/.test(legacy) && !old.has(tenant+legacy))
      old.add(tenant+legacy)
    }
  }
  return start
}
function evaluate(row,n,start){
  const scoped=n!==null && n.tenant===row.tenant && row.route==='statement'
  const result=(decision,reason,field=null)=>({
    decision,reason,field,display:decision==='new'?row.current:decision==='old'?row.legacy:null
  })
  const legacy=(reason,field)=>row.legacy===null?result('hold','noLegacy',field):result('old',reason,field)
  if(row.state==='unknown')return result('hold','reconcile')
  if(row.state==='final'){
    if(scoped && n.finalized!=='preserve')return result('hold','reviewFinal')
    return result('keep','preserve')
  }
  if(!scoped)return legacy('original')
  if(start===null)return result('hold','noEffectiveDate')
  let field=n.basis
  if(row.state==='correction'){
    if(n.correction===null)return result('hold','noCorrectionRule')
    if(n.correction==='original')field='originalAt'
  }
  if(field===null)return result('hold','noBasis')
  if(row[field]===null)return result('hold','noTime',field)
  return instant(row[field])<start?legacy('before',field):result('new','effective',field)
}
export function plan(input){
  const start=validate(input)
  const {project,request,original,notice:n}=input
  const rule=hash([project,request,original,n])
  const rows=input.rows.map(row=>{
    const before=evaluate(row,null,null)
    const now=evaluate(row,n,start)
    const inScope=row.tenant===n.tenant && row.route==='statement'
    const changed=before.decision!==now.decision || before.display!==now.display
    const owner=now.reason==='reconcile'?'運用担当':now.reason==='noLegacy'?'対応表管理者':
      now.decision==='hold'?'業務責任者':now.decision==='keep'?'記録管理者':'明細・連携担当'
    return {id:row.id,inScope,before:before.decision,...now,changed,owner,
      evidence:hash([rule,row]),approvalReused:false}
  })
  return {project,request,original,notice:n.id,target:n.to,rule,inputHash:hash(input),rows,
    changed:rows.filter(r=>r.changed).map(r=>r.id),
    held:rows.filter(r=>r.decision==='hold').map(r=>r.id),
    executed:false,publicationApproved:false,humanAcceptance:'pending'}
}

// Compare an independently preserved decision file with a complete recomputation.
// A prior decision is never treated as permission to execute.
export function reconcile(input,saved,expected){
  check(typeof expected==='string' && /^[a-f0-9]{64}$/.test(expected) && hash(saved)===expected)
  const result=plan(input)
  check(hash(result)===expected)
  return result
}

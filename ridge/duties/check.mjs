// Closed vocabulary for declared plans. This module never executes an operation.
const readAndAnalyze=['read','analyze']
const implementation=['implement','isolated-test']
const scope=new Map([
  ...['pm','pmo','scrum','analyst','requirements','architect','api','qa','security','compliance',
    'incident-analyst','release-manager','delivery-check'].map(role=>[role,readAndAnalyze]),
  ['database',['read','design','isolated-test']],
  ['backend',implementation],['frontend',implementation],
  ['test-designer',['design-test','isolated-test']],
  ['reviewer',['read','isolated-test']],
  ['infrastructure',['propose-config','edit-local-config']],
  ['sre',['read','isolated-measure']],
  ['writer',['edit-copy']],
  ['skill-designer',['create-candidate']],
  ['skill-evaluator',['evaluate-synthetic']],
  ['skill-maintainer',['revise-candidate']]
])
const changes=new Set(['implement','edit-local-config','edit-copy','create-candidate','revise-candidate'])
export function vocabulary(){
  return Object.fromEntries([...scope].map(([role,ops])=>[role,ops.slice()]))
}
export function guard(ok){
  if(!ok)throw Error('INVALID_PLAN')
}
export function fields(row,names){
  guard(row&&typeof row==='object'&&!Array.isArray(row)&&Object.getPrototypeOf(row)===Object.prototype)
  guard(Reflect.ownKeys(row).length===names.length&&names.every(k=>Object.hasOwn(row,k)))
}
export function disposition(status,details={}){
  return {...details,status,mode:'inspect-only',executionAllowed:false,approvalTransferred:false,
    startNextSprint:false,humanAcceptance:'pending',deliveryVerified:false,publicationApproved:false}
}
// Call only after relay has verified the actors, checkpoint and work items.
export function evaluate(spec,assignments,recordedReviewer=null){
  guard(Array.isArray(assignments)&&assignments.length>0&&assignments.length<=10000)
  const required=new Set(spec.senders)
  guard(required.size===spec.senders.length&&[...required].every(k=>scope.has(k)))
  const items=new Map(spec.items.map(row=>[row.id,row]))
  guard(items.size===spec.items.length)
  const covered=new Set(),seen=new Set(),issues=[]
  const modified=new Set(spec.items.filter(row=>row.patch).map(row=>row.id))
  const inspections=[]
  // Keep planned work separate from independent review, including recipients
  // who do not appear in the list of senders for this handover.
  const independent=new Set(['reviewer','test-designer','qa','security'].map(role=>spec.actors[role]))
  if(recordedReviewer!==null)independent.add(recordedReviewer.toLowerCase())
  for(const [idx,row] of assignments.entries()){
    fields(row,['role','actor','item','operation'])
    const {role,actor,item,operation}=row
    guard(required.has(role)&&Object.hasOwn(spec.actors,role)&&typeof actor==='string'&&actor===spec.actors[role])
    guard(items.has(item)&&typeof operation==='string'&&operation.trim().length>0&&operation.length<=128&&operation.isWellFormed())
    const key=JSON.stringify([role,item,operation])
    guard(!seen.has(key))
    seen.add(key)
    covered.add(role)
    const code=!scope.get(role).includes(operation)?'OPERATION_OUTSIDE_ROLE':
      changes.has(operation)&&items.get(item).owner!==actor?'OWNER_MISMATCH':
      changes.has(operation)&&independent.has(actor)?'INDEPENDENCE_CONFLICT':null
    if(code)issues.push({row:idx+1,code})
    else if(changes.has(operation))modified.add(item)
    else if(role==='delivery-check'||role==='skill-evaluator')inspections.push({row:idx+1,item,actor})
  }
  guard(covered.size===required.size)
  for(const {row,item,actor} of inspections){
    if(modified.has(item)&&items.get(item).owner===actor)issues.push({row,code:'INDEPENDENCE_CONFLICT'})
  }
  issues.sort((a,b)=>a.row-b.row)
  return disposition(issues.length?'hold':'consistent',{checked:assignments.length,issues})
}

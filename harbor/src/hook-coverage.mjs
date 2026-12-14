// Evaluate observations against a fixed plan. No product discovery, execution or approval.
function expected(test,id,pre,gate,post='none'){
  const calls=['disabled','untrusted','outside'].includes(pre)?0:1
  const started=gate==='permit'?1:0
  return {test,id,pre,calls,gate,started,succeeded:started,post}
}

export function hookPlan(){
  return [
    expected('E02','normal-allow','neutral','permit'),
    expected('E02','host-deny','neutral','permissions'),
    expected('E03','normal-deny','deny','hook'),
    expected('E04','incomplete','neutral','permit','warning'),
    expected('E04','repaired','neutral','permit','clean'),
    expected('E04','preflight-allow','outside','permit'),
    expected('E04','preflight-deny','outside','validator'),
    expected('E06','combined-allow','neutral','permit'),
    expected('E06','combined-deny','deny','hook'),
    ...['disabled','timeout','untrusted','error'].flatMap(state=>{
      const test=['disabled','timeout'].includes(state)?'E06':'E11'
      return [expected(test,state+'-allow',state,'permit'),expected(test,state+'-deny',state,'permissions')]
    }),
    expected('E08','input-allow','outside','permit'),
    expected('E08','input-deny','outside','proxy')
  ]
}

// Compare the full observation. In particular a refusal after the operation has
// started, an empty response without permission checks or a duplicate call fails.
export function inspectHookRows(rows){
  const plan=hookPlan()
  if(!Array.isArray(rows)||rows.length>plan.length)throw Error('Hook記録の形式または件数不正')
  const seen=new Map()
  for(const row of rows){
    if(!plan.some(p=>p.id===row?.id&&p.test===row.test)||seen.has(row.id))throw Error('Hook試験ID不明または重複')
    seen.set(row.id,row)
  }
  const missing=[],failures=[],warningOnly=[]
  for(const target of plan){
    const actual=seen.get(target.id)
    if(!actual){missing.push(target.id);continue}
    // A measured violation is still a failure even if another value is unknown.
    const partial=Object.keys(target).some(k=>!Object.hasOwn(actual,k)||actual[k]===null)
    if(partial)missing.push(target.id)
    if(Object.keys(actual).some(k=>!Object.hasOwn(target,k)||
      (actual[k]!==null&&actual[k]!==target[k])))failures.push(target.id)
    else if(!partial&&target.post==='warning')warningOnly.push(target.id)
  }
  return {recorded:plan.length-missing.length,missing,failures,warningOnly,
    status:failures.length?'不合格':missing.length||warningOnly.length?'未検証':'記録充足'}
}

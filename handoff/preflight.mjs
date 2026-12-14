// Supplemental screening of proposed relay records. No plan is written or approved.
import {join} from 'node:path'
import {isDeepStrictEqual as equal} from 'node:util'
import {controlBytes,digest} from '../refreshed/src/policy.mjs'
import {parseTrialJson} from '../refreshed/src/trial-json.mjs'
import {review} from '../refreshed/relay/review.mjs'

function requireInput(ok){
  if(!ok)throw Error('対象・履歴・草案または照合条件が一致しません')
}
const normalized=s=>s.normalize('NFKC').toLowerCase().replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu,'')
const hashes=s=>s.match(/[0-9a-f]{64,}/g)??[]
const placeholder=/^(?:tbd|todo|fixme|n\/a|na|未記入|あとで|記入予定|仮置き|要記入)$/i
const pin=/^[0-9a-f]{64}$/
const reference=(text,token)=>{
  const p=token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  return new RegExp('(?<![a-z0-9_./\\\\-])'+p+'(?![a-z0-9_/\\\\-]|\\.(?=\\S))').test(text)
}

// Only call this with packet shapes and source identities already verified by relay.
export function screen(packets,{current,prior=[],test}){
  const keys=Object.keys(packets).sort()
  requireInput(keys.length&&current.length&&(test===null||current.includes(test))&&
    [...current,...prior].every(r=>typeof r.sha256==='string'&&pin.test(r.sha256)))
  const valid=new Set(current.map(r=>r.sha256))
  const oldNames=[...new Set(prior.filter(r=>r.file&&!valid.has(r.sha256)).map(r=>normalized(r.file)))]
  const findings=[]
  let fields=0
  for(const name of keys){
    const {from,to,sections}=packets[name]
    for(const [field,raw] of Object.entries(sections)){
      fields++
      const text=normalized(raw)
      const report=reason=>findings.push({from,to,field,reason})
      const content=text.replace(/[0-9a-f]{64,}/g,'').trim()
      if(!/[\p{L}\p{N}]/u.test(content)||placeholder.test(content.replace(/[。.:：!?\s]+$/gu,''))){
        report('placeholder')
        continue
      }
      if(hashes(text).some(h=>!valid.has(h)))report('unbound-hash')
      if(oldNames.some(file=>reference(text,file)))report('earlier-file')
      if(from==='qa'&&to==='human-acceptance'&&field==='evidence'&&
         (!test||(!(test.file&&reference(text,normalized(test.file)))&&!hashes(text).includes(test.sha256))))
        report('no-current-test')
    }
  }
  return {packets:keys.length,fields,findings,flagged:new Set(findings.map(r=>r.from+'--'+r.to)).size,
    status:findings.length?'hold':'review-required',contentVerified:false,
    executionAllowed:false,deliveryVerified:false,publicationApproved:false,humanAcceptance:'pending'}
}

export function preflight(dir,history,checkpoint,checkpointHash,spec,folder){
  const get=(path,hash,limit)=>{
    const b=controlBytes(path,limit)
    requireInput(b?.length&&digest(b)===hash)
    return parseTrialJson(b)
  }
  const args=[dir,history,checkpoint,checkpointHash,spec,folder]
  const historyHash=digest(controlBytes(history))
  const record=review('record',...args)
  const memo=get(checkpoint,checkpointHash)
  const revisions=get(history,historyHash).revisions
  const current=[memo.evidence,memo.unapplied,memo.review.ref,...memo.sources].filter(Boolean)
  const prior=revisions.flatMap(r=>r.ledger.attempts.flatMap(a=>[a.change,a.review,a.results])).filter(Boolean)
  const packets=Object.fromEntries(Object.entries(record.inventory).map(([name,hash])=>
    [name,get(join(folder,name),hash,256*1024)]))
  const result=screen(packets,{current,prior,test:memo.evidence})
  requireInput(equal(review('record',...args),record)&&digest(controlBytes(history))===historyHash)
  return {...result,status:record.withheld.length?'hold':result.status,withheld:record.withheld.length,
    proposedPlanHash:digest(JSON.stringify(record,null,2)+'\n')}
}
if(import.meta.main){
  try{
    const args=process.argv.slice(2)
    requireInput(args.length===6&&args.every(p=>p.trim()&&!/^[\\/]{2}/.test(p)))
    const result=preflight(...args)
    console.log(JSON.stringify(result,null,2))
    if(result.status==='hold')process.exitCode=2
  }catch{
    console.error('照合を停止しました。対象、指紋、割当、資料を確認してください。')
    process.exitCode=1
  }
}

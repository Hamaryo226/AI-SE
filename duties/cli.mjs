import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {review} from '../summit/relay/review.mjs'
import {resume} from '../summit/src/continuity.mjs'
import {controlBytes,digest} from '../summit/src/policy.mjs'
import {base,release} from '../summit/src/distribution.mjs'
import {parseTrialJson} from '../summit/src/trial-json.mjs'
import {routes} from '../summit/relay/routes.mjs'
import {guard,fields,evaluate,disposition,vocabulary} from './check.mjs'

const pin=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const sourcePin='078ac488350f918f2d4082d53640b5f837c08baeb7f8c63fcda9a76a42f72937'
function resources(){
  const manifest=controlBytes(join(base,'evidence/local.json'))
  guard(release==='0.16.29'&&digest(manifest)===sourcePin)
  const names=Object.keys(vocabulary()).sort()
  guard(isDeepStrictEqual(names,Object.keys(routes).sort()))
  const {sha256}=parseTrialJson(manifest)
  const code=Object.keys(sha256).filter(k=>/^(src|relay)\/.+\.mjs$/.test(k))
  for(const key of ['src/payload.json',...code,...names.map(id=>'roles/ai-se-'+id+'.md')]){
    guard(digest(controlBytes(join(base,key)))===sha256[key])
  }
}

export function inspect(args){
  let code='USAGE'
  try{
    const [command,dir,history,memo,checkpoint,specFile,planFile,anchor,folder,recordPin]=args
    const drafts=command==='preflight'
    guard(args.every(s=>typeof s==='string'&&s.length))
    guard(drafts?args.length===10&&pin(recordPin):args.length===8&&command==='check')
    guard(pin(checkpoint)&&pin(anchor))
    code='RELEASE'
    resources()
    code='PLAN'
    const raw=controlBytes(planFile,4*1024*1024)
    guard(digest(raw)===anchor)
    const plan=parseTrialJson(raw)
    fields(plan,['format','specSha256','assignments'])
    guard(plan.format==='ai-se/duties/v1'&&pin(plan.specSha256))
    code='SPEC'
    const bytes=controlBytes(specFile)
    guard(digest(bytes)===plan.specSha256)
    const spec=parseTrialJson(bytes)
    code='RELAY'
    const {current,withheld}=review('template',dir,history,memo,checkpoint,specFile)
    guard(current.context.specHash===digest(JSON.stringify(spec)))
    const recorded=resume(dir,history,memo,checkpoint).review.reviewer
    code='ASSIGNMENTS'
    const result=evaluate(spec,plan.assignments,recorded)
    if(drafts&&result.status==='consistent'){
      code='DRAFTS'
      const report=review('preflight',dir,history,memo,checkpoint,specFile,folder)
      const unchanged=report.proposedPlanHash===null?null:report.proposedPlanHash===recordPin
      result.drafts={packets:report.packetCount,findings:report.findings.length,
        unchanged,outstanding:report.outstanding,contentVerified:false}
      if(report.findings.length)result.issues.push({code:'DRAFT_FINDINGS'})
      else if(!unchanged)result.issues.push({code:'DRAFT_CHANGED'})
      if(report.withheld.length)result.issues.push({code:'DESIGN_WITHHELD'})
      if(result.issues.length)result.status='hold'
    }
    code='CHANGED'
    guard(raw.equals(controlBytes(planFile,4*1024*1024))&&bytes.equals(controlBytes(specFile)))
    resources()
    return {...result,withheld:withheld.length,subject:release}
  }catch{
    return disposition('invalid',{code})
  }
}
if(import.meta.main){
  const result=inspect(process.argv.slice(2))
  console.log(JSON.stringify(result))
  process.exitCode={consistent:0,hold:2,invalid:1}[result.status]
}

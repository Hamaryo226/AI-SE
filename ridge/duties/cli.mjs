import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {review} from '../relay/review.mjs'
import {resume} from '../src/continuity.mjs'
import {controlBytes,digest} from '../src/policy.mjs'
import {base,release} from '../src/distribution.mjs'
import {parseTrialJson} from '../src/trial-json.mjs'
import {routes} from '../relay/routes.mjs'
import {guard,fields,evaluate,disposition,vocabulary} from './check.mjs'

const pin=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const sourcePin='7a0778afd9af551d44e67ab72a3bdc861ac1e2e1703d5c2b9028fbb2ab272287'
function resources(){
  const manifest=controlBytes(join(base,'duties/resources.json'))
  guard(digest(manifest)===sourcePin)
  const names=Object.keys(vocabulary()).sort()
  guard(isDeepStrictEqual(names,Object.keys(routes).sort()))
  const {release:subject,sha256}=parseTrialJson(manifest)
  guard(subject===release&&names.every(id=>Object.hasOwn(sha256,'roles/ai-se-'+id+'.md')))
  for(const [key,expected] of Object.entries(sha256)){
    guard(digest(controlBytes(join(base,key)))===expected)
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

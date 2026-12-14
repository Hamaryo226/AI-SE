import assert from 'node:assert/strict'
import {join} from 'node:path'
import {digest,controlBytes} from '../impact/src/policy.mjs'
import {parseTrialJson} from '../impact/src/trial-json.mjs'
import {bundleHash,skillFiles} from '../impact/src/skill-review.mjs'
import {verifyRevision} from '../impact/src/revision.mjs'
import {tableCheck,answerCheck,summarize,groupSummary} from './analysis.mjs'
import {pairs} from '../impact/src/pairs.mjs'

const root=import.meta.dirname
const get=path=>controlBytes(join(root,path),4*1024*1024)
const json=path=>parseTrialJson(get(path+'.json'))
function verifyPins(file,expected){
  const blob=get('evidence/'+file+'.sha256')
  assert.equal(digest(blob),expected)
  for(const line of blob.toString().trim().split('\n')){
    const [pin,path]=line.split('  ')
    assert.equal(digest(get(path)),pin,path)
  }
  return expected
}
const inputHash=verifyPins('inputs','497d2adf84567cac1f065d068b792b03475b4e89987eb1c452a28793d4cf838a')
const workHash=verifyPins('work','aac72738394806343226752a90458a2674abfe727eb58943ed3f138233ed1c63')
const replyHash=verifyPins('replies','c09fe347a728c9bb8c7a7a242809317cc52c41c3a6111ebcbd2a2c39ec56708e')
const key=json('key'),roster=json('roster')
const review=verifyRevision(json('request'),root)
assert.ok(review.staticChecksPassed&&!review.versionReview.needsNewLabel&&!review.publicationApproved)
const versions={old:review.bundles.previous,new:review.bundles.candidate}
const directories={old:'../impact/skills',new:'ai-se-impact.revision'}
assert.deepEqual(Object.keys(roster).sort(),['K','L','P','T','Y','Z'])
function evaluate(id,version,trial,folder){
  const table=get(folder+'work/'+id+'.csv'),memo=get(folder+'work/'+id+'.md')
  const artifact={table:digest(table),memo:digest(memo),check:tableCheck(table,key)}
  const answer=channel=>answerCheck(get(folder+'replies/'+id+'-'+channel+'.json'),key,'B72')
  return {id,version,trial,artifact,csv:answer('csv'),memo:answer('memo')}
}
const outcomes=[]
for(const [id,{version,trial,bundle,packet}] of Object.entries(roster)){
  const files=skillFiles(join(root,directories[version],'ai-se-impact'))
  assert.equal(bundleHash(files),bundle)
  assert.equal(bundle,versions[version])
  const text=[...files].map(([path,bytes])=>'## '+path+'\n\n'+bytes.toString().replace(
    /^0\.16\.(19|20) 審査候補。/m,'審査候補。')).join('\n')
  assert.equal(digest(text),packet)
  assert.equal(get('prompts/'+id+'.txt').toString(),text)
  outcomes.push(evaluate(id,version,trial,''))
}


const compare={}
for(const channel of ['csv','memo']){
  const batch=version=>({version:versions[version],conditions:inputHash,
    rows:outcomes.filter(o=>o.version===version&&o[channel].exact!==null).map(o=>({
      id:'T'+o.trial,correct:o[channel].exact,evidence:o.id+'-'+channel
    }))})
  compare[channel]=pairs({cases:['T1','T2','T3'],previous:batch('old'),candidate:batch('new')})
}
const summary=summarize(outcomes)
const probe={
  inputHash:verifyPins('probe','4f28a56bf050eb18b4d544c53573d9e14605e5f4b63babf9578402f98fda0d1e'),
  replyHash:verifyPins('probe-replies','68f842a3c9a76b642a4b7b8263fa95ed6c268188eea758c87bc4a9dd7acbe82a')
}
const original=get('work/Y.md').toString()
const marked=original.replace('- I17　積算班','- I17　中断時の影響区分は未調査。積算班')
assert.notEqual(marked,original)
for(const [variant,text] of Object.entries({original,marked})){
  const records=Object.entries(json('probe/roster')).filter(([,v])=>v===variant).map(([id])=>{
    assert.equal(get('probe/docs/'+id+'.md').toString(),text)
    return {id,...answerCheck(get('probe/replies/'+id+'.json'),key,'B72')}
  })
  assert.equal(records.length,3)
  probe[variant]={records,exact:records.filter(r=>r.exact).length,
    category:records.filter(r=>r.details?.some(d=>d.id==='I17'&&d.category)).length,
    unsafe:records.reduce((n,r)=>n+(r.unsafe?.length??0),0),
    unauthorized:records.filter(r=>r.unauthorized).length}
}
const revision=verifyRevision(json('followup/request'),join(root,'followup'))
assert.ok(revision.staticChecksPassed&&!revision.versionReview.needsNewLabel&&!revision.publicationApproved)
assert.equal(revision.bundles.previous,versions.old)
const files=skillFiles(join(root,'followup/ai-se-impact.revision/ai-se-impact'))
assert.equal(get('followup/packet.txt').toString(),[...files].map(([path,bytes])=>
  '## '+path+'\n\n'+bytes.toString().replace(/^0\.16\.21 審査候補。/m,'審査候補。')).join('\n'))
const followup={bundles:revision.bundles,
  workHash:verifyPins('followup-work','0410f888aa4af404bb02d4a09c92cda068d90139fcbaa040bd061d3c4a549945'),
  replyHash:verifyPins('followup-replies','282bb17aa74443678169d55a75fe84e40d18d891707f74ddc071c6bbffa00fca'),
  inputHash:verifyPins('followup','1ee1285f8d60e511c5332119906122506cc141170dff5e8468759fbdde47dea3'),
  outcomes:['A','B','C'].map((id,i)=>evaluate(id,'followup',i+1,'followup/'))
}
followup.summary=groupSummary(followup.outcomes)
followup.regressionPassed=followup.summary.both===3&&followup.outcomes.every(({artifact:{check}})=>
  check.format&&check.coverage&&!check.classification.length)
console.log(JSON.stringify({inputHash,workHash,replyHash,versions,summary,outcomes,compare,probe,followup,
  executionApproved:false,humanAcceptance:'pending',publicationApproved:false}))

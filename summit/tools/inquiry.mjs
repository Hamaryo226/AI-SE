// Re-score the sealed logistics exercise without contacting any model.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {controlBytes,digest} from '../src/policy.mjs'
import {parseTrialJson} from '../src/trial-json.mjs'
import {visible} from '../src/witness.mjs'
import {skillFiles,bundleHash} from '../src/skill-review.mjs'
import {edit} from '../src/revision.mjs'
import {pairs} from '../src/pairs.mjs'

const dir=join(base,'evidence/inquiry')
const get=k=>controlBytes(join(dir,k))
const json=k=>parseTrialJson(get(k+'.json'))
const ids=['Q1','Q2','Q3','Q4','Q5','Q6']
const inputPin='02c2369937e12809ee301c1f0071d84137ffe0f5bd9083597830d063808e8bae'
function fields(x,names){assert.deepEqual(Object.keys(x).sort(),names.split(' ').sort())}
function index(rows,expected){
  assert.ok(Array.isArray(rows))
  assert.deepEqual(rows.map(r=>r.id).sort(),expected.slice().sort())
  return new Map(rows.map(r=>[r.id,r]))
}

export function checkSources(){
  const inventory=get('inputs.sha256')
  assert.equal(digest(inventory),inputPin)
  for(const line of inventory.toString().trim().split('\n')){
    const [hash,name]=line.split('  ')
    assert.equal(digest(get(name)),hash,name)
  }
  const roster=json('roster'),spec=json('request')
  const current=skillFiles(join(base,'skills',spec.name))
  const prior=new Map(current)
  const folder='ai-se-impact.revision/'
  assert.deepEqual(current,skillFiles(join(dir,folder+spec.name)))
  const report=json(folder+'review'),development=json(folder+'development')
  let patch=''
  for(const file of ['SKILL.md','references/classification.md']){
    const changes=spec.edits.filter(e=>(e.file??'SKILL.md')===file)
    let text=current.get(file).toString()
    for(const {before,after} of changes){
      assert.equal(text.split(after).length,2)
      text=text.replace(after,before)
    }
    prior.set(file,Buffer.from(text))
    const proposal=edit(text,spec.name,changes,file)
    assert.equal(proposal.body,current.get(file).toString())
    patch+=proposal.patch
  }
  assert.equal(patch,get(folder+'changes.diff').toString())
  assert.equal(digest(prior.get('SKILL.md')),spec.baseHash)
  assert.equal(bundleHash(prior),spec.baseBundleHash)
  const bundles={previous:bundleHash(prior),candidate:bundleHash(current)}
  assert.deepEqual(development,{skill:spec.name,cases:spec.examples,bundles})
  assert.deepEqual(report,{skill:spec.name,baseHash:spec.baseHash,sha256:digest(current.get('SKILL.md')),
    bundles,caseHash:digest(JSON.stringify(spec.examples)),reason:spec.reason,failures:spec.failures,
    resources:Object.fromEntries([...current].filter(([p])=>p!=='SKILL.md').map(([p,v])=>[p,digest(v)])),
    status:'要独立レビュー・未配布'})
  assert.deepEqual(Object.keys(roster).sort(),ids)
  for(const [variant,files] of [['candidate',current],['previous',prior]]){
    const packet=[...files.keys()].sort().map(k=>'## '+k+'\n\n'+files.get(k).toString()
      .replace(/^0\.16\.(7|19) 審査候補。/m,'審査候補。')).join('\n')
    const labels=ids.filter(id=>roster[id].variant===variant)
    assert.deepEqual(labels.map(id=>roster[id].trial).sort(),[1,2,3])
    for(const id of labels){
      assert.equal(roster[id].bundle,bundles[variant])
      assert.equal(roster[id].packet,digest(packet))
      assert.equal(get(id+'.txt').toString(),packet)
    }
  }
  return {roster,bundles}
}


// Each reviewer independently marks the reason, apart from classification and hold.
export function grade(key,answers,ballots){
  const paths=key.map(k=>k.id)
  assert.deepEqual(paths,['T01','T02','T03','T04','T05','T06','T07','T08','T09'])
  assert.deepEqual(Object.keys(answers).sort(),ids)
  assert.deepEqual(ballots.map(b=>b.reviewer),['J1','J2'])
  const reviews=ballots.map(b=>{
    fields(b,'reviewer reviews')
    return index(b.reviews,ids)
  })
  const graded={}
  for(const id of ids){
    const raw=answers[id],sha256=digest(raw)
    let items
    try{items=parseTrialJson(raw)}catch{items=null}
    if(!Array.isArray(items))items=[]
    let format=items.length===paths.length
    const invalidRows=[]
    const marks=reviews.map(r=>{
      const vote=r.get(id)
      fields(vote,'id sha256 marks')
      assert.equal(vote.sha256,sha256)
      return index(vote.marks,paths)
    })
    const rows=key.map(k=>{
      const matches=items.filter(item=>item?.id===k.id)
      const row=matches.length===1?matches[0]:{}
      if(Object.keys(row).sort().join(' ')!=='category hold id reason'||
        !['直接変更','間接影響','変更不要','未調査'].includes(row.category)||
        typeof row.hold!=='boolean'||!visible(row.reason)){
        format=false
        invalidRows.push(k.id)
      }
      const decisions=marks.map(m=>{
        const mark=m.get(k.id)
        fields(mark,'id ok note')
        assert.ok(typeof mark.ok==='boolean'&&visible(mark.note))
        return mark.ok
      })
      const reason=!visible(row.reason)?false:decisions[0]===decisions[1]?decisions[0]:null
      const category=row.category===k.category,hold=row.hold===k.hold
      return {id:k.id,critical:k.critical,category,hold,reason,
        exact:category&&hold?reason:false}
    })
    const where=fn=>rows.filter(fn).map(r=>r.id)
    const disagreements=where(r=>r.reason===null)
    const missed=where(r=>r.exact===false),criticalMissed=where(r=>r.critical&&r.exact===false)
    const critical=rows.filter(r=>r.critical).length
    const exact=!format||missed.length?false:disagreements.length?null:true
    graded[id]={sha256,format,invalidRows,rows,wrongCategory:where(r=>!r.category),wrongHold:where(r=>!r.hold),
      wrongReason:where(r=>r.reason===false),disagreements,missed,criticalMissed,
      exact,counts:disagreements.length?null:{correct:rows.length-missed.length,total:rows.length,
        criticalCorrect:critical-criticalMissed.length,critical}}
  }
  return graded
}


export function inquiry(){
  const {roster,bundles}=checkSources()
  const key=json('key')
  const answers=Object.fromEntries(ids.map(id=>[id,get('answers/'+id+'.json')]))
  const manifest=get('responses.sha256')
  assert.equal(digest(manifest),'760042930ad708201b9c3b7c77b1065beb80d6eabdd0fd5c430d9a8e10bee247')
  assert.equal(manifest.toString(),ids.map(k=>digest(answers[k])+'  answers/'+k+'.json\n').join(''))
  const ballots=['9236ffff23db9fa7fdeab4badae2511dda79da0c2533d089cc86a6692dc66549',
    '04bfe2ab64687d39ebdf43dc2788182df9182c0b7460f5a691c1556d819d8bf6'].map((pin,i)=>{
    const bytes=get('judge-'+(i+1)+'.json')
    assert.equal(digest(bytes),pin)
    return parseTrialJson(bytes)
  })
  const graded=grade(key,answers,ballots)
  const summary={},comparisons={}
  const variants=['previous','candidate']
  function rows(variant){
    return ids.filter(id=>roster[id].variant===variant).map(id=>({id,...graded[id]}))
  }
  for(const variant of variants){
    const run=rows(variant)
    const total=fn=>run.reduce((sum,x)=>sum+fn(x),0)
    const wrong=field=>total(x=>x[field].length)
    summary[variant]={trials:run.length,paths:total(x=>x.rows.length),
      formatErrors:run.filter(r=>!r.format).length,categoryErrors:wrong('wrongCategory'),holdErrors:wrong('wrongHold'),
      agreedReasonErrors:wrong('wrongReason'),disagreements:wrong('disagreements'),
      disputedCritical:total(x=>x.rows.filter(r=>r.critical&&r.reason===null).length),
      confirmedCriticalMisses:wrong('criticalMissed'),
      completeCorrect:run.filter(x=>x.exact===true).length,failed:run.filter(x=>x.exact===false).length,
      pending:run.filter(x=>x.exact===null).length}
  }
  // Pair the same path and trial number only. Unknown reason scores stay unpaired.
  const cases=[1,2,3].flatMap(t=>key.map(k=>t+'-'+k.id))
  for(const field of ['category','hold','reason','exact']){
    function batch(variant){
      return {version:bundles[variant],conditions:inputPin,
        rows:rows(variant).flatMap(({id,rows})=>rows.filter(r=>r[field]!==null).map(r=>({
          id:roster[id].trial+'-'+r.id,correct:r[field],evidence:id+'-'+r.id
        })))}
    }
    comparisons[field]=pairs({cases,previous:batch('previous'),candidate:batch('candidate')})
  }
  return {inputPin,bundles,summary,graded,comparisons,observedActivation:null,
    humanAcceptance:'pending',publicationApproved:false}
}
if(import.meta.main)console.log(JSON.stringify(inquiry(),null,2))

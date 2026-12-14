// Read-only check of the evidence roles and open work in a draft.
// All identities come from the reconstructed history. No free text is copied to diagnostics.
import {isDeepStrictEqual as equal} from 'node:util'

export const acceptance='qa--human-acceptance.json'
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu,'')
const pins=s=>s.match(/[a-f0-9]{64,}/g)??[]
const word=/[a-z0-9_.\\/-]/i
function refers(text,token){
  if(!token||!text.includes(token))return false
  for(let i=text.indexOf(token);i>=0;i=text.indexOf(token,i+1)){
    const left=text[i-1]??'',j=i+token.length,right=text[j]??''
    if(!word.test(left)&&(right==='.'?!/\S/u.test(text[j+1]??''):!word.test(right)))return true
  }
  return false
}
const incomplete=/^(?:参考|未達なし|未確認|未実施|未入力|未検証|要確認|再テスト|なし|無し|後日(?:確認|対応)(?:する|します)?|比較(?:用|のみ)?|再試験|再確認|確認|未対応|対応予定|実施する|別途確認)(?:です)?$/u
const vague=/^(?:tbd|todo|fixme|na|未記入|あとで|記入予定|仮置き|要記入|未定|未確認|確認中|後日|未実施|再試験|(?:再)?(?:確認|試験|実施|検証)(?:予定|する|します|待ち)?)(?:です)?$/u
function placeholder(text){
  const rest=text.replace(/[a-f0-9]{64,}/g,'').replace(/[^\p{L}\p{N}]/gu,'')
  return !rest||vague.test(rest)||/^(?:(?:は|が|を|の)?(?:todo|tbd|fixme|未定|後日|確認予定))+$/u.test(rest)
}
export function templateBasis(memo){
  const pending=new Set(memo.review.unrechecked)
  return {current:memo.evidence,comparisons:[],independentReview:memo.review.status,
    outstanding:memo.results.filter(r=>r.outcome!=='passed'||memo.review.findings.includes(r.test)||pending.has(r.test))
      .map(({test,scope,outcome})=>({test,scope,outcome,finding:memo.review.findings.includes(test),
        ...(pending.has(test)?{recheckRequired:true}:{}),step:null}))}
}

export function examine(drafts,memo,history){
  const present=[memo.evidence,memo.unapplied,memo.review.ref,...memo.sources].filter(Boolean)
  const currentPins=new Set(present.map(r=>r.sha256))
  const oldTests=new Map(),oldNames=new Set()
  for(const {ledger} of history.revisions)for(const attempt of ledger.attempts){
    for(const ref of [attempt.results,attempt.change,attempt.review]){
      if(!ref||currentPins.has(ref.sha256))continue
      oldNames.add(normalize(ref.file))
      if(ref===attempt.results)oldTests.set(ref.file,ref.sha256)
    }
  }
  const knownNames=[...oldNames,...present.map(r=>normalize(r.file??r.path))].sort((a,b)=>b.length-a.length)
  const identifiers=new Set(memo.results.map(r=>normalize(r.test)))
  function testList(text){
    // Only split a run of known IDs. A path component is not a test citation.
    return text.replace(/[a-z0-9_.\\/-]+/g,(run,offset)=>{
      const suffix=run.endsWith('/')&&/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(text[offset+run.length]??'')
      const parts=(suffix?run.slice(0,-1):run).split('/')
      return parts.every(id=>identifiers.has(id))?parts.join(' '):run
    })
  }
  function bare(text){
    for(const file of knownNames)text=text.replaceAll(file,' ')
    return text.replace(/(?:sha[- ]?256[: ]*)?[a-f0-9]{64,}/g,' ')
      .replace(/[a-z][a-z0-9-]*/g,token=>identifiers.has(token)||/^[a-z][a-z0-9]*-\d+$/.test(token)?' ':token)
      .replace(/[^\p{L}\p{N}]/gu,'')
      // A particle left after removing an ID or filename adds no detail on its own.
      .replace(/^(?:については?|では|には|[のをはでがも])/u,'')
  }
  const findings=[]
  // Count from the verified history even if the acceptance draft is absent or incomplete.
  const expected=templateBasis(memo)
  const outstanding=expected.outstanding.length
  let fields=0,comparisons=0
  for(const [name,{from,to,sections,basis}] of Object.entries(drafts)){
    const issue=(field,reason)=>findings.push({from,to,field,reason})
    function screen(field,raw,comparison){
      if(typeof raw!=='string'||!raw.isWellFormed()||raw.length>2048||/[\p{Cc}\p{Cf}]/u.test(raw)){
        issue(field,'invalid-text')
        return ''
      }
      const text=normalize(raw)
      if(placeholder(text))issue(field,'placeholder')
      if(pins(text).some(h=>!currentPins.has(h)&&h!==comparison?.sha256))issue(field,'unbound-hash')
      for(const file of oldNames){
        if(file!==comparison?.file&&text.includes(file)&&(!present.some(r=>normalize(r.file??r.path).includes(file))||refers(text,file))){issue(field,'earlier-file');break}
      }
      return text
    }
    for(const [field,value] of Object.entries(sections)){
      fields++
      screen(field,value)
    }
    if(name!==acceptance)continue
    const {outstanding:work,comparisons:prior,...fixed}=basis??{}
    if(!equal({...fixed,outstanding:expected.outstanding,comparisons:[]},expected))issue('basis','current-mismatch')
    const evidence=normalize(sections.evidence)
    const evidenceDetail=bare(evidence)
    if(placeholder(evidenceDetail)||incomplete.test(evidenceDetail))issue('evidence','detail-missing')
    const latest=memo.evidence
    if(!latest||!(refers(evidence,normalize(latest.file))||refers(evidence,latest.sha256)))
      issue('evidence','no-current-test')
    if(!Array.isArray(prior)||prior.length>oldTests.size)issue('comparisons','unknown-comparison')
    else{
      const seen=new Set()
      for(const row of prior){
        const {file,sha256,reason,...extra}=row??{}
        if(Object.keys(extra).length||!oldTests.has(file)||oldTests.get(file)!==sha256||seen.has(file))
          issue('comparisons','unknown-comparison')
        else comparisons++
        seen.add(file)
        const note=screen('comparisons.reason',reason,oldTests.has(file)?{file:normalize(file),sha256:oldTests.get(file)}:null)
        const detail=bare(note)
        if(placeholder(detail)||incomplete.test(detail))issue('comparisons.reason','purpose-missing')
      }
    }
    const cited=testList(normalize(sections.unmet))
    const mentioned=text=>new Set((testList(text).match(/[a-z0-9_.\\/-]+/g)??[]).filter(t=>identifiers.has(t)))
    const steps=new Map()
    const done=/^(?:は|の)?(?:独立|第三者)(?:レビュー|再確認)(?:済み?|完了)(?:です)?$/u
    if(!Array.isArray(work)||work.length!==expected.outstanding.length)issue('outstanding','work-mismatch')
    else for(const [i,row] of work.entries()){
      const {step,...identity}=row??{}
      const target=expected.outstanding[i]
      const field='outstanding['+i+']'
      if(!equal({...identity,step:null},target))issue(field,'work-mismatch')
      const action=screen(field+'.step',step)
      const id=normalize(target.test)
      const detail=bare(action.replaceAll(id,''))
      if(placeholder(detail)||incomplete.test(detail))issue(field,'step-missing')
      const refs=mentioned(action)
      if(refs.size&&!refs.has(id))issue(field,'other-test')
      if(detail){
        const prior=steps.get(detail)
        if(prior&&!!prior.recheckRequired!==!!target.recheckRequired)issue(field,'copied-step')
        steps.set(detail,target)
      }
      if(target.recheckRequired){
        if(done.test(detail))issue(field,'recheck-contradiction')
        for(const part of cited.split(/[。、,;；]/u)){
          if(refers(part,id)&&done.test(bare(part)))issue('unmet','recheck-contradiction')
        }
      }
      if(!refers(cited,id))issue('unmet','test-missing')
    }
    const unmet=bare(normalize(sections.unmet)),retest=bare(normalize(sections.retest))
    const statesOnly=expected.outstanding.length>0&&expected.outstanding.every(r=>r.outcome==='pending'&&!r.finding&&!r.recheckRequired)
      &&/^(?:未実施|未検証|未確認)(?:です)?$/.test(unmet)
    if(!statesOnly&&(placeholder(unmet)||incomplete.test(unmet)))issue('unmet','detail-missing')
    if(placeholder(retest)||incomplete.test(retest))issue('retest','detail-missing')
  }
  return {fields,comparisons,outstanding,findings,contentVerified:false}
}

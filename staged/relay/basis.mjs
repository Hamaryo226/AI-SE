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
const incomplete=/^(?:の|を|は|で)?(?:参考|未達なし|未確認|未実施|未入力|未検証|要確認|再テスト|なし|無し|後日(?:確認|対応)(?:する|します)?|比較(?:用|のみ)?|再試験|再確認|確認|未対応|対応予定|実施する|別途確認)(?:です)?$/u
const vague=/^(?:tbd|todo|fixme|na|未記入|あとで|記入予定|仮置き|要記入|未定|未確認|確認中|後日|未実施|再試験|(?:再)?(?:確認|試験|実施|検証)(?:予定|する|します|待ち)?)(?:です)?$/u
function placeholder(text){
  const rest=text.replace(/[a-f0-9]{64,}/g,'').replace(/[^\p{L}\p{N}]/gu,'')
  return !rest||vague.test(rest)
}
export function templateBasis(memo){
  return {current:memo.evidence,comparisons:[],independentReview:memo.review.status,
    outstanding:memo.results.filter(r=>r.outcome!=='passed'||memo.review.findings.includes(r.test))
      .map(({test,scope,outcome})=>({test,scope,outcome,finding:memo.review.findings.includes(test),step:null}))}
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
  function bare(text){
    for(const file of knownNames)text=text.replaceAll(file,' ')
    return text.replace(/(?:sha[- ]?256[: ]*)?[a-f0-9]{64,}/g,' ')
      .replace(/[a-z][a-z0-9-]*/g,token=>identifiers.has(token)||/^[a-z][a-z0-9]*-\d+$/.test(token)?' ':token)
      .replace(/[^\p{L}\p{N}]/gu,'')
  }
  const findings=[]
  let fields=0,comparisons=0,outstanding=0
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
    const expected=templateBasis(memo)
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
      if(!refers(normalize(sections.unmet).replaceAll('/',' '),id))issue('unmet','test-missing')
      outstanding++
    }
    const unmet=bare(normalize(sections.unmet)),retest=bare(normalize(sections.retest))
    const statesOnly=expected.outstanding.length>0&&expected.outstanding.every(r=>r.outcome==='pending'&&!r.finding)
      &&/^(?:は)?(?:未実施|未検証|未確認)(?:です)?$/.test(unmet)
    if(!statesOnly&&(placeholder(unmet)||incomplete.test(unmet)))issue('unmet','detail-missing')
    if(placeholder(retest)||incomplete.test(retest))issue('retest','detail-missing')
  }
  return {fields,comparisons,outstanding,findings,contentVerified:false}
}

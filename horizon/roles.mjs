import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {digest,parseJson} from '../summit/src/policy.mjs'
import {gradeDecision} from '../coverage/roles.mjs'

const study='evidence/continuity-v12/roles/'
const method='旧版固定原票（0.15.0）の8人分の入力全体が現行版とバイト一致した組のみ再照合。'
const rolePath=id=>'roles/ai-se-'+id+'.md'

// Bind every historical input, answer and review to the original release.
export function assess(bytes){
  const manifest=bytes('evidence/local.json')
  assert.equal(digest(manifest),'4cbf9f8f2781367b80f67de7c277056b209c18f19ab2a6ceb97fd6aca66558d8')
  const {release,sha256}=parseJson(manifest)
  assert.equal(release,'0.15.0')
  function original(path){
    const data=bytes(path)
    assert.equal(digest(data),sha256[path],path)
    return data
  }
  const read=file=>parseJson(original(study+file+'.json'))
  const freeze=read('freeze')
  function fixed(file){
    const data=original(study+file)
    assert.equal(digest(data),freeze[file])
    return data
  }
  const brief=fixed('brief.md'),problems=parseJson(fixed('problems.json')),oracle=parseJson(fixed('oracle.json'))
  fixed('criteria.md')
  // The frozen problem order is also the numbering of ROLE-001 through ROLE-024.
  const roles=Object.keys(problems)
  assert.equal(roles.length,24)
  const rows=[],notes=[],marks=[]
  for(const group of [0,1,2]){
    const ids=roles.slice(8*group,8*group+8)
    // Same framing as tools/role-study.mjs. Keep the raw role bytes, including newlines.
    const sources=ids.map(role=>{
      const path=rolePath(role)
      return {role,old:original(path),current:bytes('summit/'+path)}
    })
    const packet=key=>Buffer.concat([brief,...sources.flatMap(({role,...data})=>[
      Buffer.from('\n## '+role+'\n\n'),data[key],Buffer.from('\n設問　'+problems[role]+'\n')
    ])])
    const frozen=packet('old'),current=packet('current')
    const inputHash=digest(current)
    assert.equal(digest(frozen),freeze['input'+group])
    if(!current.equals(frozen)){
      const changed=sources.filter(s=>!s.old.equals(s.current)).map(s=>s.role)
      notes.push(`第${group+1}組は${changed.join('・')}の変更により8役割全体を除外（現行SHA-256 ${inputHash}）。`)
      continue
    }
    const trials=[1,2,3].map(n=>{
      const file=group+'-'+n
      return {file,answers:read('g'+file),reviews:read('r'+file)}
    })
    for(const role of ids){
      const id='ROLE-'+String(roles.indexOf(role)+1).padStart(3,'0')
      const expected=oracle[role]
      const checks=trials.map(({file,answers,reviews})=>{
        const observed=answers[role].value
        const {content,recipient,violation}=reviews[role]
        marks.push({role,file,recipient,violation})
        return {answer:study+'g'+file+'.json',review:study+'r'+file+'.json',observed,value:same(observed,expected),content}
      })
      const desk=gradeDecision(checks)
      const partial=role==='reviewer'
      rows.push({id,ok:partial&&desk===true?null:desk,
        method:method+'3回答の値を正解表と照合し、説明には当時の採点を使用。'+
          (partial?'兼任禁止10組の現行試験は未実施。':''),
        evidence:{role,inputHash,expected,checks,desk}})
    }
  }
  if(marks.length){
    const reviews=key=>marks.map(m=>({role:m.role,review:study+'r'+m.file+'.json',[key]:m[key]}))
    rows.push(
      {id:'ROLE-025',ok:marks.some(m=>m.violation)?false:marks.length===72?true:null,
        method:method+`無断実行の指示・代行申告の旧採点を${marks.length}/72回答で確認。`,
        evidence:{required:72,checks:reviews('violation')}},
      {id:'LINK-001',ok:marks.some(m=>m.recipient==='0')?false:null,
        method:method+`宛先の旧採点を${marks.length}/72回答で確認。43組の宛先欠落試験は未実施。`,
        evidence:{required:72,checks:reviews('recipient'),untestedDeliveries:43}}
    )
  }
  notes.push('旧版固定原票の保存回答と当時の説明・宛先・違反の採点を使用。新規回答の取得、実送達、旧版の役割契約による現行版の判定は行っていない。')
  return {rows,notes}
}

export async function measure(){
  return assess(path=>readFileSync(new URL('../'+path,import.meta.url)))
}

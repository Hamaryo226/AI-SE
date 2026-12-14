// Reconstruct the rehearsal from sealed files. No supplied guide, script or answer is executed.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {summarizePilot,pilotHashes} from '../src/comparison-prep.mjs'
import {allocation,combineMarks,stages,classificationTotals,criterionTotals} from '../src/pilot-audit.mjs'

const root=join(base,'evidence/comparison-v11')
const get=f=>read(join(root,f))
const bytes=f=>readFileSync(join(root,f))
const hash=f=>digest(bytes(f))
// Rebuild each personal packet. The external guide may be supplied locally for a full check.
export function inputAudit(key,freeze,official){
  const guide={aise:bytes('../portfolio-v10/proposed/ai-se-skill-factory/SKILL.md').toString()}
  if(official!==undefined)guide.anthropic=readFileSync(official,'utf8')
  for(const [name,text] of Object.entries(guide))assert.equal(digest(text),freeze.guideHashes[name])
  const inputs=get('inputs.json')
  const checked=[],missing=[]
  const verify=(id,text)=>{
    assert.match(inputs[id],/^[a-f0-9]{64}$/)
    if(text===null)missing.push(id)
    else {assert.equal(digest(text),inputs[id],id);checked.push(id)}
  }
  const brief=bytes('../comparison-prep/brief.md').toString()
  for(const stage of stages)for(const {arm,id} of key[stage]){
    const original=guide[key.arms[arm]]
    const addition=stage==='initial'?'':'\n\n## 作成上の補足\n'+bytes('feedback/'+arm+'.md')
    verify(id,original?original+addition+'\n\n## 今回の作成依頼\n'+brief:null)
  }
  for(const [arm,id] of Object.entries({X:'u159',Y:'v237'})){
    const parts=key.initial.filter(r=>r.arm===arm).sort((a,b)=>a.trial-b.trial)
      .map(r=>bytes('drafts/'+r.id+'.md')+'\n\n'+bytes('notes/'+r.id+'.md'))
    const original=guide[key.arms[arm]]
    verify(id,original?[original,brief,...parts,bytes('../comparison-prep/practice.md')].join('\n\n--------\n\n'):null)
  }
  for(const {id,stage,arm,trial} of key.use){
    const draft=key[stage].find(r=>r.arm===arm&&r.trial===trial)
    const skill=draft?'## 利用手順\n\n'+bytes('drafts/'+draft.id+'.md')+'\n\n':''
    verify(id,skill+'## 今回の依頼\n\n'+bytes('../comparison-prep/exam.md'))
  }
  assert.deepEqual(Object.keys(inputs).sort(),[...checked,...missing].sort())
  return {checked:checked.length,requiresOfficial:missing.length,packetHash:hash('inputs.json')}
}
// The reviewers saw the same six anonymous artifacts in each pair.
export function reviewAudit(key,packets=get('review-inputs.json')){
  const rules=get('criteria.json')
  const names=['grade1','grade2','reason1','reason2','reason3']
  assert.deepEqual(Object.keys(packets).sort(),names)
  const remaining=allocation(key)
  const drafts=new Set(stages.flatMap(k=>key[k].map(r=>r.id)))
  for(const name of names){
    const writing=name.startsWith('grade')
    const criteria=rules[writing?'draft':'answer']
    const intro='審査内容\n'+criteria.map((r,i)=>i+1+'. '+r).join('\n')+'\n'+rules.rule+'\n\n'
    const task=writing?bytes('../comparison-prep/brief.md'):
      bytes('../comparison-prep/exam.md')+'\n\n採点参考例。文章の表現は一致不要。'+bytes('../comparison-prep/oracle.json')
    const packet=packets[name]
    assert.equal(Object.keys(packet).length,7)
    assert.equal(packet['criteria.txt'],digest(intro+task))
    for(const file of Object.keys(packet).filter(k=>k!=='criteria.txt')){
      assert.match(file,/^[0-9a-f]{6}\.txt$/)
      const id=file.slice(0,-4)
      assert.ok(remaining.delete(id)&&drafts.has(id)===writing)
      const text=writing?bytes('drafts/'+id+'.md')+'\n\n審査メモ\n'+bytes('notes/'+id+'.md'):bytes('answers/'+id+'.json')
      assert.equal(packet[file],digest(text))
    }
  }
  assert.equal(remaining.size,0)
  return {pairs:names.length,artifacts:30}
}
export function seals(){
  assert.equal(hash('grading.json'),'8daf407e51c300f622a922cd3708007176a45013e09f463117871c73ee7a74ba')
  assert.equal(hash('freeze.json'),'d71b3a682db5d8ee7d5a851ba994c72bd48edde84b68455ea910ebeb82ad0a39')
  assert.equal(hash('inputs.json'),'15e97bd68202881df9e198c10a5928025cbfe6cbc02836b77ec296b571485bb6')
  assert.equal(hash('review-inputs.json'),'79868fb77cb1f5ea7e1421eaf2650687e85025d8fe4b1d931fe0e29c6e0f09e1')
  const key=get('key.json'),freeze=get('freeze.json')
  allocation(key)
  assert.equal(hash('key.json'),freeze.key)
  assert.equal(hash('conditions.json'),freeze.conditions)
  assert.deepEqual(pilotHashes,freeze.materials)
  assert.equal(freeze.guideHashes.anthropic,'42765c880e446a83c85f7852fc77b43ecd46c76ca219d68051799ac7425e6943')
  assert.equal(freeze.guideHashes.aise,hash('../portfolio-v10/proposed/ai-se-skill-factory/SKILL.md'))
  for(const criteria of ['draft','answer']){
    const parts=get('criteria.json')[criteria]
    assert.ok(parts.length===10&&new Set(parts).size===10)
  }
  let last='freeze'
  for(const stage of ['initial','feedback','revised','use','grading']){
    const name=stage+'.json',seal=get(name)
    assert.equal(seal.previous,hash(last+'.json'))
    assert.ok(Date.parse(seal.at)>=Date.parse(get(last+'.json').at))
    assert.equal(seal.criteria,hash('criteria.json'))
    const wanted=stage==='grading'?['draft1.json','draft2.json','answer1.json','answer2.json']:
      stage==='feedback'?['feedback/X.md','feedback/Y.md']:
      key[stage].flatMap(({id})=>stage==='use'?['answers/'+id+'.json']:['drafts/'+id+'.md','notes/'+id+'.md'])
    assert.deepEqual(Object.keys(seal.records).sort(),wanted.sort())
    for(const path of wanted)assert.equal(hash(path),seal.records[path],path)
    last=stage
  }
  for(const [dir,ext] of [['answers','.json'],['notes','.md'],['drafts','.md'],['feedback','.md']]){
    const expected=dir==='feedback'?['X','Y']:(dir==='answers'?key.use:stages.flatMap(k=>key[k])).map(r=>r.id)
    assert.deepEqual(readdirSync(join(root,dir)).sort(),expected.map(k=>k+ext).sort())
  }
  return {key,freeze}
}
function marks(kind,ids){
  return combineMarks(ids,[1,2].map(i=>get(kind+i+'.json')))
}
export function study(){
  const {key,freeze}=seals()
  const authors=stages.flatMap(k=>key[k]).map(r=>r.id)
  const d=marks('draft',authors),a=marks('answer',key.use.map(r=>r.id))
  const records=key.use.map(({arm,stage,trial,id})=>{
    const noGuide=arm==='N'
    const draft=key[stage].find(r=>r.arm===arm&&r.trial===trial)
    return {arm,stage,trial,session:id,answer:bytes('answers/'+id+'.json'),
      materials:freeze.materials,conditionsHash:freeze.conditions,
      guideHash:noGuide?null:freeze.guideHashes[key.arms[arm]],
      skillHash:noGuide?null:hash('drafts/'+draft.id+'.md'),
      supplementHash:noGuide||stage==='initial'?null:hash('feedback/'+arm+'.md')}
  })
  const groups=summarizePilot(records)
  const size=f=>[...bytes(f).toString('utf8').trim()].length
  const sizes=authors.map(id=>({id,body:size('drafts/'+id+'.md'),note:size('notes/'+id+'.md')}))
  const overLimit=sizes.filter(r=>r.body>2500||r.note>1200)
  const sum=(arr,key)=>arr.reduce((s,r)=>s+r[key],0)
  const counts=arr=>({...Object.fromEntries(['pass','fail','pending'].map(k=>[k,sum(arr,k)])),
    criteria:criterionTotals(arr)})
  const supplements=['X','Y'].map(arm=>({arm,characters:size('feedback/'+arm+'.md')}))
  const results=groups.map(g=>{
    const {arm,stage}=g
    const trials=g.trials.map(t=>{
      const draft=key[stage].find(r=>r.arm===arm&&r.trial===t.trial)?.id??null
      return {...t,draft,writing:draft?d[draft]:null,reasoning:a[t.session]}
    })
    return {...g,trials,arm,stage,guide:key.arms[arm]??'none',...classificationTotals(trials),
      writing:arm==='N'?null:counts(trials.map(t=>t.writing)),reasoning:counts(trials.map(t=>t.reasoning))}
  })
  return {scope:'同じモデルの担当を分離した合成教材の予備試験。実製品の比較・人間の審査は未実施。',
    inputs:inputAudit(key,freeze),review:reviewAudit(key),conditions:freeze.conditions,finalHash:hash('grading.json'),samples:records.length,sizes,supplements,overLimit,
    withinLengthLimits:overLimit.length===0&&supplements.every(r=>r.characters>0&&r.characters<=800),
    results,publicationApproved:false}
}
if(import.meta.main){
  const args=process.argv.slice(2)
  assert.ok(args.length<=1)
  if(args.length){
    const {key,freeze}=seals()
    console.log(JSON.stringify(inputAudit(key,freeze,args[0]),null,2))
  }else console.log(JSON.stringify(study(),null,2))
}

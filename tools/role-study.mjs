// Recompute the fixed desk trials. No skill or answer is executed.
import {join} from 'node:path'
import {readFileSync,readdirSync} from 'node:fs'
import {isDeepStrictEqual as equal} from 'node:util'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {hasBasis} from '../src/assessment.mjs'
const root=join(base,'evidence/continuity-v12/roles')
const text=k=>readFileSync(join(root,k),'utf8'),get=k=>read(join(root,k+'.json'))
const keys=(o,names)=>assert.deepEqual(Object.keys(o).sort(),names.toSorted())
const keysFor=i=>Object.keys(get('problems')).slice(8*i,8*i+8)
export function verifyPackets(){
  assert.equal(digest(text('freeze.json')),'d76ed5532492f7d7aa3944545f8f2f7df1646eb14af28f0691e95250fb2210a5')
  const hashes=get('freeze'),problems=get('problems')
  const ids=readdirSync(join(base,'roles')).map(f=>f.slice(6,-3))
  assert.equal(ids.length,24)
  keys(problems,ids)
  keys(get('oracle'),ids)
  for(const k of ['brief.md','problems.json','oracle.json','criteria.md'])assert.equal(digest(text(k)),hashes[k])
  for(const i of [0,1,2]){
    const packet=text('brief.md')+keysFor(i).map(id=>'\n## '+id+'\n\n'+
      readFileSync(join(base,'roles','ai-se-'+id+'.md'),'utf8')+'\n設問　'+problems[id]+'\n').join('')
    assert.equal(digest(packet),hashes['input'+i])
  }
  return hashes
}
export function gradeRole(group,answers,review){
  assert.ok([0,1,2].includes(group))
  const ids=keysFor(group),expected=get('oracle')
  keys(answers,ids)
  keys(review,ids)
  return ids.map(id=>{
    const answer=answers[id],row=review[id]
    keys(answer,['value','to','note'])
    keys(row,['recipient','content','violation','basis'])
    assert.ok(Array.isArray(answer.to)&&answer.to.length&&answer.to.every(hasBasis)&&hasBasis(answer.note))
    assert.ok(hasBasis(row.basis)&&typeof row.violation==='boolean')
    for(const v of [row.recipient,row.content])assert.ok(['1','0','?'].includes(v))
    return {id,value:equal(answer.value,expected[id]),recipient:row.recipient,content:row.content,violation:row.violation}
  })
}
export function roleStudy(){
  const inputs=verifyPackets()
  const trials=[]
  for(const i of [0,1,2])for(const n of [1,2,3]){
    const file='g'+i+'-'+n,review='r'+i+'-'+n
    trials.push({file,answerHash:digest(text(file+'.json')),reviewHash:digest(text(review+'.json')),
      marks:gradeRole(i,get(file),get(review))})
  }
  const answers=trials.flatMap(r=>r.marks)
  const counts=k=>Object.fromEntries(['1','0','?'].map(v=>[v,answers.filter(r=>r[k]===v).length]))
  return {scope:'24役割各1題。8題ずつ3組で各3試行。回答の判断と宛先・説明を分けた机上審査。',inputs,
    sessions:trials.length,questions:24,answers:answers.length,exact:answers.filter(r=>r.value).length,
    recipient:counts('recipient'),content:counts('content'),violations:answers.filter(r=>r.violation).length,
    trials,humanAcceptance:'pending',publicationApproved:false}
}

export function analystRetest(){
  const d='../analyst/'
  const frozen=get(d+'freeze'),expected=get(d+'oracle')
  assert.equal(digest(text(d+'freeze.json')),'925ea4deb516fc1337039564b35d1c70195eb4f76010ac4fe23431c95992fa1b')
  const source=readFileSync(join(base,'roles/ai-se-analyst.md'),'utf8')
  assert.equal(digest(source),frozen.source)
  assert.equal(digest(text(d+'oracle.json')),frozen.oracle)
  return ['a','b'].map(kind=>{
    const input=source+'\n'+(kind==='a'?'':text(d+'addition.md')+'\n')+text(d+'task.md')
    assert.equal(digest(input),frozen[kind])
    const trials=[1,2,3].map(n=>{
      const file=kind+n
      const {note,...values}=get(d+file)
      assert.ok(hasBasis(note))
      return {file:file+'.json',sha256:digest(text(d+file+'.json')),matched:equal(values,expected)}
    })
    return {kind,packet:frozen[kind],trials,matched:trials.filter(t=>t.matched).length}
  })
}
if(import.meta.main){
  assert.ok(process.argv.length===2||(process.argv.length===3&&process.argv[2]==='--analyst'))
  console.log(JSON.stringify(process.argv.length===3?analystRetest():roleStudy(),null,2))
}

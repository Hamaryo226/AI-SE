import {display} from './pages.mjs'
import assert from 'node:assert/strict'
import {digest} from '../verified/src/policy.mjs'
import {chain,save,shuffle} from './freeze.mjs'
import {json,outputs,raw,utf} from './dispatch.mjs'

export const fields={
  create:['rules','revision','limits','tests'],
  use:['aBasis','aHandover','bBasis','bHandover','critical']
}
const rules=()=>utf(raw('review/rules.md'))
const groups={create:6,use:9}
export function allocate(plan){
  const batches={}
  for(const [task,size] of Object.entries(groups))for(const r of [1,2]){
    const ids=shuffle(plan.jobs.filter(j=>j.task===task).map(j=>j.id))
    for(let i=0;i<ids.length;i+=size)batches[task[0]+r+(1+i/size)]=ids.slice(i,i+size)
  }
  return {rules:digest(rules()),batches}
}
export function audit(plan,assignment){
  const {batches}=assignment
  const expected=allocate(plan)
  assert.equal(assignment.rules,expected.rules)
  assert.deepEqual(Object.keys(batches).sort(),Object.keys(expected.batches).sort())
  for(const [task,size] of Object.entries(groups))for(const r of [1,2]){
    const prefix=task[0]+r
    const ids=Object.keys(batches).filter(k=>k.startsWith(prefix)).flatMap(k=>{
      assert.equal(batches[k].length,size)
      return batches[k]
    })
    assert.deepEqual(ids.sort(),plan.jobs.filter(j=>j.task===task).map(j=>j.id).sort())
  }
}
export function prompt(plan,ids){
  const job=id=>plan.jobs.find(j=>j.id===id)
  const create=job(ids[0]).task==='create'
  const files=create?['task/brief.md']:['task/exam.md','task/criteria.md','task/key.json']
  const head=[rules(),...files.map(k=>utf(raw(k)))].join('\n')
  const order=fields[job(ids[0]).task]
  return head+'\n回答はIDをキー、各値は '+order.join(', ')+', reason のみをキーに持つオブジェクト。\n'
    +ids.map(id=>'【'+id+'】\n'+outputs(job(id)).map((k,i)=>
      (create?(i?'【審査メモ】':'【利用者に渡る本文】'):'【利用回答】')+'\n'+(create&&!i?utf(raw(k)).replace(/^name: [^\r\n]+/m,'name: daily-allocation'):utf(raw(k)))).join('\n')).join('\n')
}
export function checkVotes(task,ids,data){
  assert.deepEqual(Object.keys(data).sort(),ids.slice().sort())
  for(const vote of Object.values(data)){
    assert.deepEqual(Object.keys(vote).sort(),[...fields[task],'reason'].sort())
    for(const k of fields[task]){
      if(task==='create'||k==='critical')assert.equal(typeof vote[k],'boolean')
      else assert([0,1,2].includes(vote[k]))
    }
    assert(typeof vote.reason==='string'&&vote.reason.trim().length>0)
  }
}
export function gradeInputs(plan,assignment){
  audit(plan,assignment)
  return Object.fromEntries(Object.entries(assignment.batches).map(([k,ids])=>[k,digest(prompt(plan,ids))]))
}
if(import.meta.main){
  const action=process.argv[2]
  if(action==='allocate')save('review/assignment',allocate(json('plan')))
  else {
    const {plan,previous}=chain()
    const assignment=json('review/assignment')
    const record={previous,assignment:digest(raw('review/assignment.json')),inputs:gradeInputs(plan,assignment)}
    if(action==='lock')save('review/record',record)
    else {
      assert.deepEqual(json('review/record'),record)
      assert(Object.hasOwn(record.inputs,action))
      display(prompt(plan,assignment.batches[action]),Number(process.argv[3]))
    }
  }
}

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {raw,json,utf,packet,outputs} from '../dispatch.mjs'
import {pages} from '../pages.mjs'
import {digest} from '../../verified/src/policy.mjs'
import {chain} from '../freeze.mjs'
import {gradeInputs,prompt} from '../blind.mjs'

function check(text){
  const parts=pages(text)
  assert(parts.length)
  assert(parts.every(s=>Buffer.byteLength(s)<=10000&&s.isWellFormed()))
  assert.equal(parts.join(''),text)
}
test('改行と多バイトの境界を含む長文を欠落なく再構築',()=>{
  for(let n=0;n<5;n++)check('a'.repeat(9996+n)+'🌸\r\n日本 語\n'.repeat(2000))
})
test('中断試行を混入させず、初回割当と保存物を照合',()=>{
  const old=json('interrupted/plan'),plan=json('plan')
  assert.deepEqual(old.taskPins,plan.taskPins)
  assert.equal(old.conditionHash,digest(raw('interrupted/protocol.md')))
  assert.notEqual(old.conditionHash,plan.conditionHash)
  const recorded=json('interrupted/evidence/amend')
  assert.equal(recorded.previous,digest(raw('interrupted/evidence/initial.json')))
  assert.equal(json('interrupted/evidence/initial').previous,digest(raw('interrupted/plan.json')))
  for(const j of old.jobs){
    assert(!plan.jobs.some(n=>n.id===j.id))
    if(j.task==='create'&&j.stage==='initial'){
      for(const k of outputs(j))assert.equal(digest(raw('interrupted/'+k)),recorded.outputs[k])
    }
    if(j.task==='amend')assert(utf(raw('interrupted/'+outputs(j)[0])).trim())
  }
})
test('再配布時の43資料と12審査組の再結合と照合',()=>{
  const {plan,verified}=chain()
  assert.equal(verified,43)
  for(const job of plan.jobs)
    if(job.task==='use'||plan.guides[job.arm].kind!=='official')check(packet(plan,job))
  const assignment=json('review/assignment')
  assert.deepEqual(gradeInputs(plan,assignment),json('review/record').inputs)
  for(const ids of Object.values(assignment.batches))check(prompt(plan,ids))
})

test('匿名審査資料に割当外のID・出典を含めず、本文とメモを明示区分',()=>{
  const plan=json('plan'),{batches}=json('review/assignment')
  for(const [k,ids] of Object.entries(batches)){
    const text=prompt(plan,ids)
    for(const j of plan.jobs)assert.equal(text.includes(j.id),ids.includes(j.id))
    assert(!/Anthropic|Claude Code|skill-creator|AI-SE|ai-se-skill-factory/i.test(text))
    for(const tag of ['【利用者に渡る本文】','【審査メモ】','【利用回答】']){
      const expected=k[0]==='c'?tag!=='【利用回答】':tag==='【利用回答】'
      assert.equal(text.split(tag).length-1,expected?ids.length:0)
    }
  }
})

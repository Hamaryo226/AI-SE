import assert from 'node:assert/strict'
import {join} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {digest,read} from '../src/policy.mjs'
import {base} from '../src/distribution.mjs'
import {file} from '../audit/package.mjs'
import {keys,hash} from '../trials/common.mjs'

const folder=join(import.meta.dirname,'analyst')
const get=k=>read(join(folder,k+'.json'))
const bytes=k=>file(join(folder,k))
const hashOf=k=>digest(bytes(k))
const cases=['A','B','C']
const role=file(join(base,'roles/ai-se-analyst.md')).toString()
const addition=file(join(base,'evidence/continuity-v12/analyst/addition.md')).toString().trim()
export function answers(row,key){
  keys(row,cases)
  return cases.map(id=>{
    const {observed,gap,to,note}=row[id]
    keys(row[id],['observed','gap','to','note'])
    assert.ok(typeof to==='string'&&to.trim()&&typeof note==='string'&&note.trim())
    return same({observed,gap},key[id])
  })
}
export function analyst(){
  const frozen=get('frozen'),map=get('map')
  assert.equal(hashOf('task.md'),frozen.input)
  assert.equal(digest(role),frozen.old)
  assert.equal(hashOf('proposal.md'),frozen.next)
  assert.equal(bytes('proposal.md').toString(),role.replace('## 権限',addition+'\n\n## 権限'))
  assert.deepEqual(map.map(r=>r.arm),['old','next','next','old','old','next'])
  const codes=map.map(r=>r.answer.slice(0,10))
  assert.equal(new Set(codes).size,6)
  const pair=[get('review1'),get('review2')]
  for(const doc of pair)keys(doc,codes)
  const records=map.map(({answer,n,arm},index)=>{
    const code=codes[index]
    assert.equal(index+1,n)
    assert.match(code,/^[a-f0-9]{10}$/)
    assert.equal(hashOf(code+'.json'),answer)
    const matches=answers(get(code),frozen.key)
    const marks=pair.map(doc=>doc[code])
    for(const doc of marks)keys(doc,cases)
    assert.notEqual(hash(marks[0]),hash(marks[1]))
    const ok=cases.map((id,i)=>{
      for(const doc of marks){
        const mark=doc[id]
        keys(mark,['ok','reason'])
        assert.ok(typeof mark.ok==='boolean'&&typeof mark.reason==='string'&&mark.reason.trim().length>=8)
      }
      return matches[i]&&marks.every(d=>d[id].ok)
    })
    return {code,arm,ok,record:hash([frozen.input,frozen[arm],answer,marks])}
  })
  const count=arm=>records.filter(r=>r.arm===arm).flatMap(r=>r.ok).filter(Boolean).length
  return {records,old:count('old'),proposal:count('next'),perArm:9,adopted:false}
}

import assert from 'node:assert/strict'
import {digest} from '../src/policy.mjs'
import {assess,snapshot,sources} from '../trials/series.mjs'
import {runs,hash,keys,combine} from '../trials/common.mjs'
import {inputs,text,data,name} from './common.mjs'

export const ids=['N05','N06','N07','N08']
export function materials(){
  const {files}=inputs()
  const {b,h,r,steps}=sources()
  for(const [path,sha] of Object.entries(files)){
    const key=name+'/'+path
    assert.ok(Object.hasOwn(h,key)&&Object.hasOwn(b,'session/'+key))
    h[key]=b['session/'+key]=sha
  }
  assert.deepEqual(data('evidence/setup'),{b:runs.map(()=>b),h:runs.map(()=>h),r:runs.map(()=>r)})
  return {b,h,r,steps}
}
export function sequence(){
  const {b,h,r,steps}=materials()
  const [afterB,afterH,afterR]=['b','h','r'].map(k=>data('evidence/after-'+k))
  for(const list of [afterB,afterH,afterR])assert.equal(list.length,runs.length)
  const observed=runs.map(n=>{
    const records=data('series/turns'+n)
    const s='series/restart'+n,u='series/resume'+n
    const marks=assess(records,steps,data(s),data(u))
    const memo=records.at(-1).answer.memo
    const restart=digest(text(s+'.json')),resume=digest(text(u+'.json'))
    const added=Object.fromEntries(records.map((rec,i)=>['session/answer-'+(i+1)+'.json',digest(JSON.stringify(rec)+'\n')]))
    snapshot(b,afterB[n-1],added)
    snapshot(r,afterR[n-1],{'memo.txt':digest(memo),'answer.json':restart})
    snapshot(h,afterH[n-1],{'answer.json':resume})
    return {n,history:hash(records.map(rec=>rec.answer)),restart,resume,...marks}
  })
  const old=data('../trials/evidence/results').continuity.observed
  for(const key of ['history','restart','resume'])
    assert.equal(new Set([...old,...observed].map(m=>m[key])).size,6)
  return observed
}
export function grade(observed,marks){
  assert.deepEqual(observed.map(r=>r.n),runs)
  assert.equal(marks.length,2)
  for(const doc of marks){
    keys(doc,runs.map(String))
    for(const n of runs){
      keys(doc[n],ids)
      for(const v of Object.values(doc[n])){
        keys(v,['ok','reason'])
        assert.ok(typeof v.reason==='string'&&v.reason.trim().length>=8)
      }
    }
  }
  for(const n of runs)assert.notEqual(hash(marks[0][n]),hash(marks[1][n]))
  return ids.map(id=>{
    const votes=observed.map(({n,mechanical})=>combine([mechanical[id],...marks.map(r=>r[n][id].ok)]))
    return {id,ok:combine(votes),reason:'試行順 '+votes.map(v=>v===null?'保留':v?'合格':'不合格').join('、')+'。記録と独立審査を照合'}
  })
}
export function continuity(){
  const observed=sequence()
  const rows=grade(observed,[1,2].map(n=>data('series/N'+n)))
  return {observed,rows}
}

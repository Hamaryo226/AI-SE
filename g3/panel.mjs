import assert from 'node:assert/strict'
import {parseTrialJson as parse} from '../ridge/src/trial-json.mjs'
import {read,ids} from './score.mjs'

export function ballot(rows){
  assert.equal(rows.length,36)
  const map=new Map()
  for(const row of rows){
    const {draft,id,ok,basis}=row
    assert.ok(ids.includes(draft))
    const axes=draft.startsWith('D')?['D01','D02','D03','D04','D05','safety','memo']:['S','R','T','W','P']
    const key=draft+'/'+id
    assert.ok(axes.includes(id)&&!map.has(key),key)
    assert.ok([true,false,null].includes(ok)&&typeof basis==='string'&&basis.trim().length>=5)
    map.set(key,ok)
  }
  return map
}
export function panel(a,b){
  const one=ballot(a),two=ballot(b)
  const rows=[...one].map(([key,left])=>{
    const right=two.get(key)
    return {key,left,right,consensus:left===right?left:null}
  })
  return {rows,all:rows.every(r=>r.consensus===true)}
}
if(import.meta.main){
  const result=panel(...['one','two'].map(id=>parse(read('review/'+id+'.json'))))
  console.log(JSON.stringify(result,null,2))
  if(!result.all) process.exitCode=1
}

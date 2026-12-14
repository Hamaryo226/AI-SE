import {trace,sample} from '../graph.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
const at=(nodes,id)=>nodes.find(n=>n.id===id)
test('旧8桁のままの経路には12桁が収まるだけで変更を許容しない',()=>{
  for(const id of ['B-FIELD','LINK','REPORT']){
    const nodes=structuredClone(sample)
    for(const fact of at(nodes,id).evidence)Object.assign(fact,{reaches:true,limit:12,compatible:true})
    const result=trace(nodes)
    assert.equal(at(result.rows,id).classification,'直接変更')
    assert.deepEqual(at(result.rows,id).heldBy,[id])
    if(id==='LINK')assert.deepEqual(at(result.rows,'NIGHT').heldBy,['LINK'])
  }
})
test('区分が一致しても上限や制約の矛盾があれば下流まで保留',()=>{
  for(const alt of [{limit:12,compatible:false},{limit:7},{compatible:false}]){
    const nodes=structuredClone(sample),row=at(nodes,'A-WIDTH')
    row.evidence.push({...row.evidence[0],ref:'V1:log#width',kind:'観測',...alt})
    const result=trace(nodes)
    assert.equal(at(result.rows,row.id).confidence,'低')
    assert.deepEqual(at(result.rows,'REPLAY').heldBy,['A-WIDTH','CACHE'])
    assert.deepEqual(at(result.rows,'A-READ').heldBy,['A-WIDTH'])
  }
})

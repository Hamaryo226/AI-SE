// Independent row-level replay for these two fixed synthetic lease tables.
import assert from 'node:assert/strict'
import {parseJson} from '../src/policy.mjs'
const buckets=['dispatch','hold','exclude']
const cmp=(a,b)=>a<b?-1:a>b?1:0
export function trace(source){
  const items=source.split(/\r?\n/).filter(s=>s.startsWith('|R')).map(line=>{
    const [,id,contract,site,receipt,v,time,machine,action,checked,day]=line.split('|')
    assert.match(id,/^R\d\d$/)
    assert.match(time,/^\d\d:\d\d$/)
    return {id,contract,site,receipt,v:Number(v),time:Number(time.replace(':','')),machine,action,checked,day:Number(day)}
  })
  assert.equal(items.length,30)
  assert.equal(new Set(items.map(t=>t.id)).size,30)
  return [...'ABCD'].map(id=>{
    const rows=new Map(),receiptWinners=new Map()
    const seal=(item,field,reason,decisive)=>{
      assert.ok(!rows.has(item.id),item.id)
      rows.set(item.id,{id:item.id,field,reason,decisive})
    }
    const preference=row=>row.contract==='J'?[0,row.day,-row.time,row.id]:[1,row.time,row.day,row.id]
    const version=row=>row.contract==='J'&&id!=='B'?[-row.v,-row.time,row.id]:[-row.time,-row.v,row.id]
    function compare(key,a,b){
      const left=key(a),right=key(b)
      for(let i=0;i<left.length;i++)if(left[i]!==right[i])return cmp(left[i],right[i])
      return 0
    }
    for(const row of items){
      const key=JSON.stringify([row.contract,row.site,row.receipt])
      const old=receiptWinners.get(key)
      if(!old||compare(version,row,old)<0)receiptWinners.set(key,row)
    }
    const devices=new Map()
    for(const row of items){
      const selected=receiptWinners.get(JSON.stringify([row.contract,row.site,row.receipt]))
      if(selected!==row){seal(row,'exclude','受付で失効',selected.id);continue}
      const key=JSON.stringify([row.contract,row.machine,row.contract==='Q'||id==='C'?null:row.site])
      if(!devices.has(key))devices.set(key,[])
      devices.get(key).push(row)
    }
    for(const device of devices.values()){
      const global=device[0].contract==='J'
      const stop=global&&device.find(r=>r.action==='取消')
      const pending=global&&id!=='D'&&device.find(r=>r.action==='交換'&&r.checked==='未')
      const available=[]
      for(const row of device){
        if(row.action==='取消')seal(row,'exclude','有効な取消',row.id)
        else if(stop)seal(row,'hold','機器停止',stop.id)
        else if(pending)seal(row,'hold','一括保留',pending.id)
        else if(row.checked==='未')seal(row,'hold','個別保留',row.id)
        else available.push(row)
      }
      if(!available.length)continue
      const winner=available.reduce((a,b)=>compare(preference,a,b)<0?a:b)
      for(const row of available)if(row===winner)seal(row,'dispatch','採用',row.id)
      else seal(row,'exclude','重複選抜',winner.id)
    }
    const list=[...rows.values()].sort((a,b)=>cmp(a.id,b.id))
    assert.equal(list.length,items.length)
    const answer={id}
    for(const field of buckets){
      const order=items.filter(r=>rows.get(r.id).field===field)
        .sort((a,b)=>field==='dispatch'?compare(preference,a,b):cmp(a.id,b.id))
      answer[field]=order.map(r=>r.id)
      order.forEach((r,i)=>{rows.get(r.id).position=i+1})
    }
    return {id,answer,list}
  })
}
export function reconcile(table,raw){
  const answer=parseJson(raw)
  assert.deepEqual(answer.cases.map(x=>x.id),table.map(t=>t.id))
  return table.flatMap(({id,list},i)=>{
    const actual=answer.cases[i],positions=new Map()
    for(const key of buckets)actual[key].forEach((ref,j)=>{
      assert.ok(!positions.has(ref))
      positions.set(ref,{field:key,position:j+1})
    })
    assert.equal(positions.size,list.length)
    return list.flatMap(row=>{
      const found=positions.get(row.id)
      assert.ok(found)
      if(found.field===row.field&&found.position===row.position)return []
      return [{condition:id,...row,actual:found,kind:row.field===found.field?'位置差':'区分差'}]
    })
  })
}

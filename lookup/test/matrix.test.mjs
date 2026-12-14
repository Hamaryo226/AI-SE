import assert from 'node:assert/strict'
import test from 'node:test'
import {fixture,withTables} from '../bridge.mjs'
import {legacyScreen,screen,NumberMap} from '../../lab/model.mjs'

// Independent reference reuses the previous one-row authorization behavior
// and NumberMap. Corrupt mappings are covered separately in bridge.test.
function reference(data){
  const row=({id,fee,...rest})=>({...rest,memberId:id,feeYen:fee})
  const before=data.legacy.map(row)
  const current=data.current.map(row)
  const register=new NumberMap(data.mapping.map(({tenant,id,old})=>({tenant,memberId:id,legacyId:old})))
  return (actor,body)=>{
    if(actor.role==='guest')return {status:403,row:null}
    let id=body.number
    if(body.mode==='legacy'){
      const old=before.find(m=>legacyScreen(actor,m)?.id===id)
      if(!old)return {status:404,row:null}
      id=register.lookupNew(actor.tenant,old.memberId)
    }
    const hit=current.map(m=>screen(actor,m)).find(r=>r?.id===id&&r!==null)
    return hit?{status:200,row:hit}:{status:404,row:null}
  }
}

test('LK-18 全権限・法人・支店・入力番号の直積で先行モデルとSQLを突合する',()=>{
  const data=fixture()
  const expected=reference(data)
  const queries=[]
  for(const mode of ['legacy','current']){
    const set=new Set(data[mode].map(r=>r.id))
    set.add(mode==='legacy'?'00000000':'000000000000')
    for(const number of set)queries.push({mode,number})
  }
  const counts={200:0,403:0,404:0}
  withTables(data,lookup=>{
    for(const tenant of ['A','B','Z'])for(const branch of ['01','02','99'])
    for(const role of ['reader','clerk','approver','guest'])for(const body of queries){
      const actor={tenant,branch,role}
      const observed=lookup(actor,JSON.stringify(body))
      assert.deepEqual(observed,expected(actor,body),JSON.stringify([actor,body]))
      counts[observed.status]++
    }
  })
  assert.deepEqual(counts,{200:39,403:117,404:312})
})

test('LK-19 旧新の支店と契約を独立に変更し、対象違いを一件も返さない',()=>{
  for(const origin of ['01','02'])for(const destination of ['01','02'])
  for(const contract of ['K0001','K1111'])for(const branch of ['01','02']){
    const data=fixture()
    data.legacy.find(r=>r.contract==='K0001').branch=origin
    const match=data.current.find(r=>r.contract==='K0001')
    Object.assign(match,{branch:destination,contract})
    withTables(data,lookup=>{
      const actor={tenant:'A',branch,role:'reader'}
      const res=lookup(actor,JSON.stringify({mode:'legacy',number:'00001234'}))
      const status=origin!==branch?404:origin!==destination||contract!=='K0001'?409:200
      assert.deepEqual(res,{status,row:status===200?{id:'000000001234',fee:1005,renew:false}:null})
    })
  }
})

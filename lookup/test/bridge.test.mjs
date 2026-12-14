import assert from 'node:assert/strict'
import test from 'node:test'
import {fixture,read,replay,simulate,validBody,withTables} from '../bridge.mjs'
import {fixture as source,NumberMap,partnerRecord,nightly} from '../../lab/model.mjs'

const data=fixture()
const first={tenant:'A',branch:'01',role:'reader'}
const old={mode:'legacy',number:'00001234'}
const modern={mode:'current',number:'000000001234'}
const request=(rows,s,b)=>withTables(rows,lookup=>lookup(s,JSON.stringify(b)))
const response=(rows,s,b)=>simulate((session,text)=>withTables(rows,f=>f(session,text)),s,b)

test('LK-01 CSV4件を維持し架空の両表・対応・手計算の原票を照合する',()=>{
  const convert=({tenant,branch,memberId:id,feeYen:fee,contract})=>({tenant,branch,id,fee,contract})
  assert.deepEqual(data.legacy.slice(0,4),source().map(convert))
  for(const table of [data.legacy,data.current]){
    assert.equal(new Set(table.map(r=>r.tenant+r.id)).size,table.length)
    assert.equal(new Set(table.map(r=>r.contract)).size,table.length)
  }
  for(const row of data.legacy){
    const match=data.mapping.filter(m=>m.tenant===row.tenant&&m.old===row.id)
    assert.equal(match.length,1)
    const item=data.current.find(m=>m.tenant===row.tenant&&m.id===match[0].id)
    assert.equal(row.branch,item.branch)
    assert.equal(row.contract,item.contract)
  }
  assert.equal(data.legacy.length,data.mapping.length)
  const result=replay()
  assert.equal(result.length,58)
  assert.equal(result.filter(r=>r.critical).length,35)
  assert.deepEqual([200,400,403,404].map(s=>result.filter(r=>r.observed.status===s).length),[15,25,9,9])
  assert.ok(data.cases.every(r=>r.reason.trim()&&typeof r.critical==='boolean'))
  const reversed=structuredClone(data)
  for(const key of ['legacy','current','mapping'])reversed[key].reverse()
  assert.deepEqual(replay(reversed),result)
})

test('LK-02 TSからの有効な照会条件を照会SQLに渡し全応答を表示状態まで照合',async()=>{
  const statuses={200:'found',403:'forbidden',404:'missing'}
  const uiCases=data.cases.filter(c=>validBody(c.body))
  assert.equal(uiCases.length,32)
  for(const {session,body,id,expected:{status,row}} of uiCases){
    assert.deepEqual(await response(data,session,body),{status:statuses[status],row},id)
  }
})

test('LK-03 前方衝突・末尾衝突・初回移行と異なる対応・金額変更',()=>{
  const local=data.current.filter(r=>r.tenant==='A'&&r.branch==='01')
  assert.deepEqual(local.filter(r=>r.id.startsWith(old.number)).map(r=>r.id),['000012340000'])
  assert.equal(local.filter(r=>r.id.endsWith(old.number)).length,2)
  assert.equal(request(data,first,old).row.id,modern.number)
  assert.deepEqual(request(data,first,{...old,number:'76543210'}).row,
    {id:'900000000007',fee:9999999999,renew:false})
})

const faults=[
  ['対応なし',d=>d.mapping=[]],
  ['対象法人のみ対応なし',d=>d.mapping=d.mapping.filter(m=>m.tenant!=='A')],
  ['旧番号に複数の対応',d=>d.mapping.push({tenant:'A',old:old.number,id:'123400001234'})],
  ['新番号の逆引きが複数',d=>d.mapping.push({tenant:'A',old:'00999999',id:modern.number})],
  ['新表に該当法人なし',d=>d.current=d.current.filter(r=>r.tenant!=='A')],
  ['旧表の重複',d=>d.legacy.push({...d.legacy[0]})],
  ['新表の重複',d=>d.current.push({...d.current.find(r=>r.contract==='K0001')})],
  ...[['branch','02'],['contract','K1111'],['fee',-1],['fee',10000000000],['fee',null]].map(([field,value])=>
    [field+'='+value,d=>{ d.current.find(r=>r.contract==='K0001')[field]=value }])
]
for(const [reason,alter] of faults)test('LK-04 旧照会の不整合で非表示 '+reason,async()=>{
  const broken=structuredClone(data)
  alter(broken)
  assert.deepEqual(request(broken,first,old),{status:409,row:null})
  assert.deepEqual(await response(broken,first,old),{status:'conflict',row:null})
  assert.equal(request(broken,{...first,branch:'02'},old).status,404)
  assert.equal(request(broken,{...first,role:'unauthorized'},old).status,403)
  const other={...first,tenant:'B'}
  if(!broken.mapping.length){
    assert.deepEqual(request(broken,other,old),{status:409,row:null})
    assert.equal(request(broken,other,modern).row.fee,5000)
  }else assert.equal(request(broken,other,old).row.fee,5000)
})

test('LK-05 旧表と対応表が空でも新規を照会できる。値の欠落や重複時は止まる',()=>{
  const rows={...data,legacy:[],mapping:[]}
  assert.equal(request(rows,first,modern).row.fee,1005)
  assert.equal(request(rows,first,old).status,404)
  assert.equal(request({...rows,current:[]},first,modern).status,404)
  assert.equal(request({...rows,current:rows.current.concat(rows.current)},first,modern).status,409)
})

test('LK-06 重複キー・末尾トークン・不正なUTF-8では処理しない',()=>{
  withTables(data,lookup=>{
    for(const text of ['{"mode":"legacy","number":"00001234","nu\\u006dber":"12340000"}',
      JSON.stringify(old)+' {}',Buffer.from([0xff])]){
      assert.deepEqual(lookup(first,text),{status:400,row:null})
    }
  })
})

test('LK-07 対応表と連携8+10桁、保留、夜間CSV新番号列を表示内容と照合',()=>{
  const numbers=new NumberMap(data.mapping.map(({tenant,old,id})=>({tenant,legacyId:old,memberId:id})))
  const rows=data.current.map(({id,fee,...rest})=>({...rest,memberId:id,feeYen:fee}))
  const lines=nightly(rows,rows)
  assert.equal(lines.length,rows.length)
  let holds=0
  for(const item of rows){
    const {tenant,branch,memberId,contract}=item
    const {row}=request(data,{tenant,branch,role:'reader'},{...modern,number:memberId})
    assert.ok(lines.includes([tenant,row.id,contract,row.fee].join(',')))
    const out=partnerRecord(item,numbers)
    const origin=data.legacy.find(r=>r.contract===contract)
    if(!origin){
      assert.deepEqual(out,{state:'HOLD',reason:'ID_MAP_REQUIRED'})
      holds++
    }else{
      assert.equal(out.record,origin.id+String(row.fee).padStart(10,'0'))
      assert.equal(Buffer.byteLength(out.record),18)
    }
  }
  assert.equal(holds,1)
})

test('LK-08 API案は契約GETを保持し、一覧廃止・入力条件・応答項目を照合',()=>{
  const api=read('modern/contracts.openapi.json')
  const oldApi=read('../lab/modern/contracts.openapi.json')
  const {Lookup,Member,...schemas}=api.components.schemas
  assert.deepEqual(schemas,oldApi.components.schemas)
  assert.deepEqual(api.security,oldApi.security)
  assert.deepEqual(api.components.securitySchemes,oldApi.components.securitySchemes)
  const {'/api/members/lookup':endpoint,...paths}=api.paths
  assert.deepEqual(paths,oldApi.paths)
  assert.deepEqual(Object.keys(endpoint),['post'])
  const {requestBody,responses}=endpoint.post
  assert.equal(requestBody.required,true)
  const ref=record=>record.content['application/json'].schema.$ref
  assert.equal(ref(requestBody),'#/components/schemas/Lookup')
  assert.equal(ref(responses[200]),'#/components/schemas/Member')
  assert.deepEqual(Object.keys(responses).map(Number),[200,400,403,404,409,415,503])
  for(const [code,r] of Object.entries(responses)){
    if(code!=='200')assert.equal(r.content,undefined)
    assert.deepEqual(r.headers['Cache-Control'].schema.enum,['no-store'])
    assert.deepEqual(r.headers['X-Member-Lookup'].schema.enum,['1'])
  }
  assert.equal(Member.additionalProperties,false)
  assert.deepEqual(Member.required,['id','fee','renew'])
  assert.deepEqual(Member.properties.fee,schemas.Contract.properties.feeYen)
  assert.equal(Member.properties.id.$ref,'#/components/schemas/MemberId')
  assert.equal(Member.properties.renew.type,'boolean')
  assert.equal(Lookup.oneOf.length,2)
  for(const {body,id} of data.cases){
    const options=Lookup.oneOf.filter(({required,properties:p,additionalProperties})=>{
      assert.equal(additionalProperties,false)
      assert.deepEqual(required,['mode','number'])
      return body&&Object.keys(body).length===2&&p.mode.enum.includes(body.mode)&&
        typeof body.number==='string'&&body.number.length===p.number.minLength&&
        body.number.length===p.number.maxLength&&new RegExp(p.number.pattern).test(body.number)
    })
    assert.equal(options.length,Number(validBody(body)),id)
  }
})

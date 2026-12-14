import test from 'node:test'
import assert from 'node:assert/strict'
import {Script} from 'node:vm'
import {readFileSync} from 'node:fs'
import {digest} from '../../src/policy.mjs'
import {createLookup as before} from '../history/before.ts'
import {createLookup,initial} from '../modern/lookup.ts'
import {read,fixture} from '../bridge.mjs'

const row={id:'000000001234',fee:1005,renew:false}
const valid=()=>Response.json(row,{headers:{'X-Member-Lookup':'1'}})

test('LK-12 旧タブは一覧を取得済みなら要求を送らず別会員を表示し得る',()=>{
  const vue=readFileSync(new URL('../../lab/modern/Members.vue',import.meta.url),'utf8').replaceAll('\r\n','\n')
  const filter=vue.match(/const visible = computed\((.+)\)/)[1]
  assert.equal(digest(filter),'e19a2898d757c777fadb9247587d1fde17ef66ba782ed83c5c4d38a25a14db69')
  const saved=fixture().current.filter(r=>r.tenant==='A'&&r.branch==='01')
  const result=new Script('('+filter+')()').runInNewContext({
    members:{value:saved},query:{value:'00001234'}
  },{timeout:1000})
  assert.deepEqual(Array.from(result,r=>r.id),['000012340000'])
  assert.notEqual(result[0].id,row.id)
})

test('LK-13 APIの未配備を会員なしと誤認しない。修正前の挙動を再現',async()=>{
  const previous=read('evidence/before-header.json')
  assert.equal(digest(readFileSync(new URL('../history/before.ts',import.meta.url))),
    previous.prior.find(f=>f.path.endsWith('/lookup.ts')).sha256)
  async function observe(factory,reply){
    let view
    const ui=factory(v=>{view=v},async()=>reply())
    ui.select('legacy')
    ui.edit('00001234')
    await ui.submit()
    ui.dispose()
    return view.status
  }
  const absent=()=>new Response(null,{status:404})
  const wrong=()=>Response.json(row,{headers:{'X-Member-Lookup':'2'}})
  assert.equal(await observe(before,absent),previous.noVersion404)
  assert.equal(await observe(before,()=>Response.json(row)),previous.noVersion200)
  assert.equal(previous.noVersion404,'missing')
  assert.equal(previous.noVersion200,'found')
  for(const make of [absent,wrong,()=>Response.json(row),()=>new Response(null,{status:403})]){
    assert.equal(await observe(createLookup,make),'failed')
  }
  assert.equal(await observe(createLookup,valid),'found')
  assert.equal(await observe(createLookup,()=>new Response(null,{status:404,headers:{'X-Member-Lookup':'1'}})),'missing')
})

test('LK-14 待機期限で照会を中止し遅延成功を無視する。再試行と画面退避後の消去',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let state
  const calls=[]
  const ui=createLookup(v=>{state=v},(_,options)=>{
    const p=Promise.withResolvers()
    calls.push({...p,signal:options.signal})
    return p.promise
  })
  ui.select('legacy')
  ui.edit('00001234')
  const stalled=ui.submit()
  t.mock.timers.tick(14999)
  assert.equal(state.status,'loading')
  t.mock.timers.tick(1)
  assert.equal(state.status,'failed')
  assert.equal(calls[0].signal.aborted,true)
  const retry=ui.submit()
  calls[0].resolve(valid())
  await stalled
  assert.equal(state.status,'loading')
  calls[1].resolve(valid())
  await retry
  assert.equal(state.status,'found')
  ui.clear()
  assert.deepEqual(state,initial)
  ui.select('legacy')
  ui.edit('00001234')
  const hidden=ui.submit()
  ui.clear()
  calls[2].resolve(valid())
  await hidden
  t.mock.timers.tick(15000)
  assert.deepEqual(state,initial)
  assert.equal(calls[2].signal.aborted,true)
  ui.dispose()
})

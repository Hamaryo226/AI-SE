// Exercise only the two reviewed filter bodies. No browser, servlet, Vue or jQuery runtime.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {digest} from '../src/policy.mjs'
import {fixture,legacyScreen,screen,migrate} from '../lab/model.mjs'

function extract(path,pattern,hash){
  const src=readFileSync(new URL('../lab/'+path,import.meta.url),'utf8').replaceAll('\r\n','\n')
  const part=src.match(pattern)?.[1]
  assert.equal(digest(part),hash,'画面の検索処理が変更されました。再確認が必要です')
  return part
}
const legacy=extract('legacy/members.jsp',/<script>([\s\S]+?)<\/script>/,
  '9bc8f83a9cb5993c5c571a1de1b258f575564276d86346219560923b46794ede')
const vue=extract('modern/Members.vue',/const visible = computed\((.+)\)/,
  'e19a2898d757c777fadb9247587d1fde17ef66ba782ed83c5c4d38a25a14db69')
function searchBefore(data,value){
  let handle
  const rows=data.map(({id})=>({id,visible:true}))
  const jQuery=item=>{
    if(item==='#member')return {on(event,f){assert.equal(event,'input');handle=f}}
    if(item==='tbody tr')return {each(f){rows.forEach(r=>f.call(r))}}
    assert.ok(rows.includes(item))
    return {toggle(flag){item.visible=flag},children(){return {first:()=>({text:()=>item.id})}}}
  }
  new Script(legacy).runInNewContext({jQuery},{timeout:1000})
  handle.call({value})
  return rows.filter(r=>r.visible).map(r=>r.id)
}
function searchAfter(data,value){
  const rows=new Script('('+vue+')()').runInNewContext({members:{value:data},query:{value}},{timeout:1000})
  return Array.from(rows,r=>r.id)
}
function data(role){
  const rows=fixture()
  rows.push({...rows[0],memberId:'12340000',contract:'K0005'})
  const actor={role,tenant:'A',branch:'01'}
  return [rows.map(r=>legacyScreen(actor,r)).filter(Boolean),
    migrate(rows).rows.map(r=>screen(actor,r)).filter(Boolean)]
}
test('LAB-07 旧新の検索式を単体実行。空・部分・完全一致・境界外と役割を比較',()=>{
  for(const role of ['clerk','reader','approver','unknown']){
    const [a,b]=data(role)
    const visible=role!=='unknown'
    assert.equal(a.length,visible?2:0)
    assert.equal(b.length,a.length)
    assert.ok([...a,...b].every(r=>r.renew===(role==='clerk')))
    for(const [query,oldIds,newIds] of [
      ['',['00001234','12340000'],['000000001234','000012340000']],
      ['0000',['00001234'],['000000001234','000012340000']],
      ['1234',['12340000'],[]],
      ['000000001234',[],['000000001234']],
      ['０',[],[]],['0000000012345',[],[]]
    ]){
      assert.deepEqual(searchBefore(a,query),visible?oldIds:[])
      assert.deepEqual(searchAfter(b,query),visible?newIds:[])
    }
  }
})
test('LAB-02 同一の8桁を入力しても前方一致で別会員が残る例を検出する',()=>{
  const [a,b]=data('reader')
  assert.deepEqual(searchBefore(a,'00001234'),['00001234'])
  assert.deepEqual(searchAfter(b,'00001234'),['000012340000'])
  assert.deepEqual(searchAfter(b,'000000001234'),['000000001234'])
})

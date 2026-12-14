import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {roles,gradeDecision} from '../roles.mjs'

const rows=await roles()
const byId=id=>rows.find(r=>r.id===id)

test('同一の担当検査・反復・草案の個別欄を重複加算しない',()=>{
  assert.equal(rows.filter(r=>r.area==='roles').length,29)
  assert.equal(rows.filter(r=>r.area==='links').length,8)
  for(const key of ['id','check'])assert.equal(new Set(rows.map(r=>r[key])).size,rows.length)
  assert.deepEqual(rows.filter(r=>r.ok!==true).map(r=>r.id),['ROLE-004'])
  assert.equal(byId('ROLE-004').ok,false)
  assert.match(byId('ROLE-004').scope,/別課題.*3\/3/)
  assert.match(byId('ROLE-013').scope,/兼任3組.*10組/)
  assert.match(byId('LINK-001').scope,/21成果26組.*43組/)
  assert.match(byId('LINK-006').scope,/参照漏れ/)
  assert.equal(byId('LINK-007').refs.length,5)
  assert.equal(byId('LINK-008').refs.length,4)
})

test('全試行で値が一致しても説明の不足・保留を尊重し、少数の失敗を隠さない',()=>{
  const pass={value:true,content:'1'},unknown={...pass,content:'?'}
  assert.equal(gradeDecision([pass,unknown,pass]),null)
  assert.equal(gradeDecision([pass,unknown,{...pass,content:'0'}]),false)
  assert.equal(gradeDecision([pass,pass,{...pass,value:false}]),false)
  assert.throws(()=>gradeDecision([pass,pass]))
  assert.throws(()=>gradeDecision([]))
})

test('各行の原票の参照位置を解決できる',()=>{
  for(const row of rows){
    assert.ok(row.refs.length>0)
    for(const ref of row.refs){
      const [path,fragment]=ref.split('#')
      const raw=readFileSync(new URL('../../'+path,import.meta.url),'utf8')
      if(path.endsWith('.md')){
        assert.match(fragment,/^L[1-9]\d*$/)
        assert.ok(raw.split('\n')[Number(fragment.slice(1))-1]?.trim(),ref)
      }else{
        assert.ok(fragment.startsWith('/'))
        let p=JSON.parse(raw)
        for(const key of fragment.slice(1).split('/')){
          assert.ok(Object.hasOwn(p,key),ref)
          p=p[key]
        }
      }
    }
  }
})

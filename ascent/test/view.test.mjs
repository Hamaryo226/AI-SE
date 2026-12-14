import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {render} from '../view.mjs'
const result=JSON.parse(fs.readFileSync('computed.json'))
const html=render(result)
test('台帳の行を全数保持し、根拠に含む文字をHTMLにしない',()=>{
  assert.equal((html.match(/<details /g)??[]).length,1600)
  assert.equal((html.match(/<dt>設問 /g)??[]).length,3000)
  assert.equal((html.match(/<dt>旧基準（参考）/g)??[]).length,2)
  for(const condition of ['対象80件中76件以上発動','対象外80件中誤発動4件以下'])
    assert.ok(html.includes('<dt>合格条件</dt><dd>15本ごとに6環境、各3試行の全てで'+condition))
  assert.equal((html.match(/<script>/g)??[]).length,1)
  assert.equal((html.match(/data-changed="true"/g)??[]).length,result.summary.changes.length)
  const temp=structuredClone(result)
  temp.ledger[0].details[0].reason='<b>"条件"&テスト</b>'
  assert.ok(render(temp).includes('&lt;b&gt;&quot;条件&quot;&amp;テスト&lt;/b&gt;'))
})
test('実際の埋め込みスクリプトを模擬DOMで実行し絞り込みと解除を確認',async()=>{
  const rows=[...html.matchAll(/<details (.*?)>(.*?)<\/details>/g)].map(([,attributes,textContent])=>({
    dataset:Object.fromEntries([...attributes.matchAll(/data-(\w+)="([^"]+)"/g)].map(m=>[m[1],m[2]])),
    textContent:textContent.replace(/<[^>]+>/g,''),hidden:false
  }))
  const callbacks={}
  const controls={addEventListener:(event,fn)=>callbacks[event]=fn}
  const ids={controls,count:{},q:{value:''},result:{value:''},source:{value:''},skill:{value:''},changed:{},critical:{}}
  const document={querySelectorAll:()=>rows,getElementById:name=>ids[name]}
  vm.runInNewContext(html.split('<script>')[1].split('</script>')[0],{document,queueMicrotask},{timeout:5000})
  const count=()=>rows.filter(r=>!r.hidden).length
  assert.equal(count(),1600)
  ids.q.value='ai-se-skill-factory-positive-01-01'
  callbacks.input()
  assert.equal(count(),1)
  ids.q.value=''
  ids.result.value='未検証'
  callbacks.input()
  assert.equal(count(),12)
  ids.skill.value='skill-factory'
  ids.q.value='O01 Windows'
  callbacks.input()
  assert.equal(count(),1)
  ids.result.value=ids.skill.value=ids.q.value=''
  ids.changed.checked=true
  callbacks.input()
  assert.equal(count(),result.summary.changes.length)
  ids.changed.checked=false
  ids.source.value='独立文書審査'
  callbacks.input()
  assert.equal(count(),64)
  ids.source.value='継続試験'
  callbacks.input()
  assert.equal(count(),4)
  ids.source.value='業務試験'
  callbacks.input()
  assert.equal(count(),32)
  ids.critical.checked=true
  ids.result.value='不合格'
  callbacks.input()
  assert.equal(count(),result.business.exercise.rows.filter(r=>r.critical&&r.ok===false).length)
  ids.critical.checked=false
  ids.result.value=''
  ids.source.value=''
  callbacks.reset()
  await Promise.resolve()
  assert.equal(count(),1600)
})

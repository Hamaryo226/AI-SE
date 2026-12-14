import test from 'node:test'
import assert from 'node:assert/strict'
import {columns,machine,manuscript} from '../machine.mjs'
import {verify} from '../verify-task.mjs'
import {combine,judge} from '../scoring.mjs'
const expected=verify()
const serial=JSON.stringify(expected)
const score=x=>machine(JSON.stringify(x),expected)

test('二つの実装が同じ全72区分を返し、正解は全項目一致',()=>{
  const {checks,mismatches}=score(expected)
  assert.equal(Object.values(checks).length,16)
  assert.ok(Object.values(checks).every(Boolean))
  assert.deepEqual(mismatches,[])
})
test('順序だけが異なる同一区分内の全ての2行交換を検出',()=>{
  let count=0
  for(const [index,row] of expected.cases.entries())for(const col of columns){
    const n=row[col].length
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      const sample=structuredClone(expected),a=sample.cases[index][col]
      ;[a[i],a[j]]=[a[j],a[i]]
      const {mismatches,checks}=score(sample)
      assert.equal(checks[row.id+'.all'],true)
      assert.equal(mismatches.length,1)
      const [diff]=mismatches
      assert.equal(diff.field,row.id+'.'+col)
      assert.ok(diff.sameCount&&diff.sameMembers)
      assert.deepEqual(diff.positions.map(x=>x.at),[i+1,j+1])
      count++
    }
  }
  assert.equal(count,expected.cases.reduce((n,r)=>n+columns.reduce((s,k)=>s+r[k].length*(r[k].length-1)/2,0),0))
})
test('各区分の件数も全24行の網羅性も同じ誤選抜を全組み合わせで検出',()=>{
  for(const [i,row] of expected.cases.entries()){
    let pairs=0
    for(const [p,k] of columns.entries())for(const l of columns.slice(p+1)){
      for(const a of row[k].keys())for(const b of row[l].keys()){
        const doc=structuredClone(expected),r=doc.cases[i]
        ;[r[k][a],r[l][b]]=[r[l][b],r[k][a]]
        const {mismatches,checks}=score(doc)
        assert.equal(checks[row.id+'.all'],true)
        assert.equal(mismatches.length,2)
        assert.ok(mismatches.every(x=>x.sameCount&&!x.sameMembers))
        pairs++
      }
    }
    assert.equal(pairs,(24**2-columns.reduce((s,k)=>s+row[k].length**2,0))/2)
  }
})
test('欠落、二重計上、未知行、IDの表記差、余分な行を検出',()=>{
  for(const mutate of [a=>a.pop(),a=>a[0]=a[1],a=>a[0]='E99',a=>a[0]=a[0].toLowerCase(),a=>a.push('E11')]){
    const sample=structuredClone(expected)
    mutate(sample.cases[1].selected)
    const {checks}=score(sample)
    assert.equal(checks['B.selected'],false)
    assert.equal(checks['B.all'],false)
    assert.equal(checks['A.selected'],true)
  }
})
test('破損JSON、同名キー、コードフェンス、前置きは書式不合格・内容未判定',()=>{
  for(const text of ['{',serial.replace('{','{"cases":[],'),serial.replace('{','{"\\u0063ases":[],'),'前置き'+serial,'~~~'+serial+'~~~',Buffer.from([255])]){
    const {checks}=machine(text,expected)
    assert.equal(checks.format,false)
    assert.equal(checks['C.selected'],null)
  }
})
test('案の順序・重複・型・過不足を判定し、採点可能な別の案は保持',()=>{
  for(const fn of [d=>d.cases.reverse(),d=>d.cases.pop(),d=>d.cases[1].id='C',d=>d.cases[1].hold=[2],d=>d.cases[1].n=1,d=>delete d.note,d=>d.note=7]){
    const doc=structuredClone(expected)
    fn(doc)
    const {checks}=score(doc)
    assert.equal(checks.format,false)
    assert.equal(checks['A.selected'],true)
  }
  assert.ok(machine('  '+JSON.stringify({note:expected.note,cases:expected.cases})+'\n',expected).checks.format)
})
test('本文・メモの文字数は改行と補助文字を含めコードポイントで数える',()=>{
  const top='---\nname: ai-se-demo-allocation\ndescription: 展示枠の試算\n---\n# 実演\n'
  const body=top+'枠'.repeat(2500-top.length)
  const note='𠮷'.repeat(1200)
  assert.equal(manuscript(body,note).checks.length,true)
  assert.equal(manuscript(body+'\n',note).checks.length,false)
  assert.equal(manuscript(body,note+'a').checks.length,false)
  assert.equal(manuscript(top,'0.16.27').checks.masked,false)
  assert.equal(manuscript(top.replace('試算','試算:'),note).checks.header,false)
})
test('評価不能・否定の優先、不一致の保存、票の欠落と重複の拒否',()=>{
  const ballot=(ok,reason)=>({subject:{A:{ok,reason}}})
  const a=ballot(true,'必要な上限と採否の根拠が全てある')
  const b=ballot(false,'会社別上限について記載していない')
  const run=(...v)=>judge(['subject'],['A'],v).subject
  assert.equal(combine([true,null]),null)
  assert.equal(combine([true,null,false]),false)
  assert.equal(run(a,b).results.A,false)
  assert.equal(run(a,b).disputes.length,1)
  for(const votes of [[a],[a,a],[a,{}],[a,ballot('yes','意味は同じでも型が不正')],[a,ballot(null,'不明')]])assert.throws(()=>run(...votes))
})

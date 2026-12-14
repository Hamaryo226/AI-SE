import test from 'node:test'
import assert from 'node:assert/strict'
import {appendFileSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {projectInspector} from '../src/project-isolation.mjs'
import {fixture} from '../tools/project-isolation.mjs'

function projects(t){
  const temp=mkdtempDisposableSync(join(tmpdir(),'A01 独立点検-'))
  t.after(()=>temp.remove())
  const a=fixture(temp.path,'a'),b=fixture(temp.path,'b')
  const inspect=projectInspector([a.profile,b.profile])
  return {a:a.input,b:b.input,inspect}
}

test('A01 設計署名の照合中に基準・差分・証跡が変われば後続を呼ばず、復元後に引き継げる',t=>{
  const {a,b,inspect}=projects(t)
  const now=Date.now()
  let reads,change
  // A has one revision. compact checks the unsigned story first, then the
  // inspector checks its signed request. Edit after the first pass has ended.
  t.mock.method(Date,'now',()=>{
    if(++reads===2)change()
    return now
  })
  for(const file of ['src/member.mjs','v2.diff','review-2.json','tests-1.json']){
    const path=join(a.root,file)
    const original=readFileSync(path)
    reads=0
    change=()=>appendFileSync(path,'\n')
    const calls=[]
    const result=inspect(a,event=>calls.push(event.project))
    assert.ok(reads>=2)
    assert.notDeepEqual(readFileSync(path),original)
    assert.equal(result.decision,'deny',file)
    assert.deepEqual(calls,[],file)
    assert.equal(inspect(b,event=>calls.push(event.project)).decision,'handoff')
    writeFileSync(path,original)
    assert.equal(inspect(a,event=>calls.push(event.project)).decision,'handoff')
    assert.deepEqual(calls,['b','a'])
  }
})

test('A01 照合開始時は有効でも後続を呼ぶ時点で期限切れなら拒否',t=>{
  const {a,inspect}=projects(t)
  const expires=Date.parse(a.receipt.expires)
  let reads=0,calls=0
  t.mock.method(Date,'now',()=>++reads<=2?expires-1:expires)
  const result=inspect(a,()=>calls++)
  assert.equal(result.decision,'deny')
  assert.equal(calls,0)
  assert.ok(reads>=3)
})

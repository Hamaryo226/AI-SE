import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdirSync,mkdtempDisposableSync,realpathSync,writeFileSync,readFileSync} from 'node:fs'
import {digest} from '../../refreshed/src/policy.mjs'
import {edit} from '../hook.mjs'
import {guarded,preview} from '../preview.mjs'

const products=['codex','claude','copilot']
const denied={pre:'deny',candidateHash:null,executionAllowed:false}
test('候補の完全置換では不備を開始前に6回阻止し、正常6回を保持',()=>{
  const result=guarded()
  assert.equal(result.prevented,6)
  assert.equal(result.validWrites,6)
  assert.equal(result.field,'未検証')
  for(const r of result.pairs){
    assert.equal(r.malformed.started,0)
    assert.equal(r.malformed.unchanged,true)
    assert.equal(r.valid.post,'clean')
  }
})
test('重複キー、空白だけ、上限超過、欠けたUnicode、未対応名は拒否し文面を返さない',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'編集例-'))
  const root=realpathSync(tmp.path),name='record.JSON',pin=digest('[]')
  writeFileSync(join(root,name),'[]')
  for(const p of products){
    const check=(value,path=name)=>preview(p,root,edit(p,path,value),pin)
    for(const v of ['{"x":1,"\\u0078":2}','  ','"\ud800"','"'+ 'x'.repeat(524288)+'"'])
      assert.deepEqual(check(v),denied)
    for(const path of ['record.txt','data/record.JSON','absent.json','record.json\n'])
      assert.deepEqual(check('{}',path),denied)
    assert.deepEqual(check('{"結果":1}'),{pre:'neutral',candidateHash:digest('{"結果":1}'),executionAllowed:false})
    assert.equal(readFileSync(join(root,name),'utf8'),'[]')
  }
})
test('変更済み原本に対する置換・旧指紋の再利用・余分な指示は拒否する',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'編集例-'))
  const root=realpathSync(tmp.path),name='record.json'
  writeFileSync(join(root,name),'[[]]')
  for(const p of products){
    const e=edit(p,name,'{}')
    assert.deepEqual(preview(p,root,e,digest('[]')),denied)
    if(p!=='claude')assert.deepEqual(preview(p,root,e,digest('[[]]')),denied)
    assert.deepEqual(preview(p,root,{...e,cwd:root},digest('[[]]')),denied)
    assert.equal(readFileSync(join(root,name),'utf8'),'[[]]')
  }
})
test('現行規約による拒否は例外なく候補検査にも反映する',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'編集例-'))
  const root=realpathSync(tmp.path),name='record.json'
  writeFileSync(join(root,name),'[]')
  const policy=join(root,'.ai-se','policies')
  mkdirSync(policy,{recursive:true})
  writeFileSync(join(policy,'organization.json'),JSON.stringify({denyTools:['Write','replace_string_in_file','apply_patch']}))
  for(const p of products)
    assert.deepEqual(preview(p,root,edit(p,name,'{}'),digest('[]')),denied)
})

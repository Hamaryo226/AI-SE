import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {linkSync,mkdirSync,mkdtempDisposableSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {jsonPreview} from '../src/json-preview.mjs'
import {digest} from '../src/policy.mjs'

const products=['codex','claude','copilot']
const original='[]',pin=digest(original),valid='{"例":1}',name='source.json'
const hold={status:'hold',pre:'deny',candidateHash:null,humanAcceptance:'pending',executionAllowed:false}
const invalid='製品・作業場所・原本の指紋・変更要求ファイルを確認してください。'
function edit(product,path=name,value=valid,old=original){
  if(product==='claude')return {tool_name:'Write',tool_input:{file_path:path,content:value}}
  if(product==='copilot')return {toolName:'replace_string_in_file',
    toolArgs:JSON.stringify({filePath:path,oldString:old,newString:value})}
  const input=['*** Begin Patch','*** Update File: '+path,'@@','-'+old,'+'+value,'*** End Patch'].join('\n')
  return {tool_name:'apply_patch',tool_input:{input}}
}
function fixture(t){
  const tmp=mkdtempDisposableSync(join(tmpdir(),'JSON 置換-'))
  t.after(()=>tmp.remove())
  const parent=realpathSync(tmp.path),root=join(parent,'案件'),file=join(parent,'event.json')
  mkdirSync(root)
  const source=join(root,name)
  writeFileSync(source,original)
  function check(product,event,hash=pin){
    const bytes=JSON.stringify(event)
    writeFileSync(file,bytes)
    const previous=process.exitCode
    try{
      process.exitCode=0
      const result=jsonPreview([product,root,hash,file])
      assert.equal(process.exitCode,result.status==='hold'?2:0)
      assert.equal(readFileSync(file,'utf8'),bytes)
      return result
    }finally{process.exitCode=previous}
  }
  return {root,source,file,check}
}

test('完全置換　3形式×2拡張子の不完全な案を保留。正常案も確認待ちで原本と変更要求を保持',t=>{
  const {root,check}=fixture(t)
  for(const path of [name,'SECOND-1.JSON']){
    writeFileSync(join(root,path),original)
    for(const p of products){
      assert.deepEqual(check(p,edit(p,path,'{"非公開":')),hold)
      const event=edit(p,path)
      assert.deepEqual(check(p,event),{status:'review',pre:'neutral',beforeHash:pin,
        eventHash:digest(JSON.stringify(event)),candidateHash:digest(valid),
        humanAcceptance:'pending',executionAllowed:false})
      assert.equal(readFileSync(join(root,path),'utf8'),original)
    }
  }
  assert.deepEqual(readdirSync(root).sort(),['SECOND-1.JSON',name])
})

test('完全置換　原本の指紋が古い場合と旧文の部分一致を保留。改行も指紋に含める',t=>{
  const {source,check}=fixture(t)
  const updated='[[]]'
  writeFileSync(source,updated)
  for(const p of products){
    assert.deepEqual(check(p,edit(p,name,valid,updated)),hold)
    if(p!=='claude')assert.deepEqual(check(p,edit(p),digest(updated)),hold)
    assert.equal(check(p,edit(p,name,valid,updated),digest(updated)).status,'review')
  }
  writeFileSync(source,original+'\n')
  assert.deepEqual(check('claude',edit('claude')),hold)
  assert.deepEqual(check('copilot',edit('copilot'),digest(original+'\n')),hold)
  assert.equal(readFileSync(source,'utf8'),original+'\n')
})

test('完全置換　現行規約の拒否と規約の解析失敗を全形式で維持する',t=>{
  const {root,source,check}=fixture(t)
  const dir=join(root,'.ai-se','policies')
  mkdirSync(dir,{recursive:true})
  for(const rule of ['{"denyTools":["Write","replace_string_in_file","apply_patch"]}','{']){
    writeFileSync(join(dir,'organization.json'),rule)
    for(const p of products)assert.deepEqual(check(p,edit(p)),hold)
  }
  assert.equal(readFileSync(source,'utf8'),original)
})

test('完全置換　重複キー、空白のみ、欠けたUnicode、512 KiBを超す候補と原本は保留',t=>{
  const {source,check}=fixture(t)
  const limit='"'+ 'x'.repeat(512*1024-2)+'"'
  for(const p of products){
    for(const value of ['{"x":1,"\\u0078":2}','   ','"\ud800"',limit+' '])
      assert.deepEqual(check(p,edit(p,name,value)),hold)
  }
  assert.equal(check('claude',edit('claude',name,limit)).candidateHash,digest(limit))
  writeFileSync(source,limit+' ')
  assert.deepEqual(check('claude',edit('claude'),digest(limit+' ')),hold)
})

test('完全置換　別名、下位・上位、未作成、別拡張子、追加指示、複数差分を保留',t=>{
  const {root,source,check}=fixture(t)
  mkdirSync(join(root,'sub'))
  for(const path of ['sub/a.json','../other.json','source.txt'])writeFileSync(join(root,path),original)
  for(const p of products){
    for(const path of ['sub/a.json','../other.json','source.txt','missing.json','source.json\n',source])
      assert.deepEqual(check(p,edit(p,path)),hold)
    assert.deepEqual(check(p,{...edit(p),cwd:root}),hold)
    assert.deepEqual(check(p,{...edit(p),approved:true}),hold)
  }
  const patch=edit('codex')
  patch.tool_input.input+='\n'+patch.tool_input.input
  assert.deepEqual(check('codex',patch),hold)
  assert.deepEqual(check('claude',edit('codex')),hold)
  const duplicate=edit('copilot')
  duplicate.toolArgs=duplicate.toolArgs.replace('{','{"oldString":"[]",')
  assert.deepEqual(check('copilot',duplicate),hold)
  linkSync(source,join(root,'alias.json'))
  for(const p of products)assert.deepEqual(check(p,edit(p)),hold)
})

test('完全置換　引数と変更要求の異常は内容やパスを含まない固定エラー',t=>{
  const {root,source,file}=fixture(t)
  const args=['claude',root,pin,file]
  const reject=args=>assert.throws(()=>jsonPreview(args),{message:invalid})
  writeFileSync(file,JSON.stringify(edit('claude')))
  for(const input of [[],[...args,'--apply'],['other',root,pin,file],['claude',root,'abc',file],
    ['claude',source,pin,file],['claude','//host/share',pin,file],['claude',root,pin,'//host/private.json'],
    ['claude',root,pin,join(root,'private.json')]])reject(input)
  for(const data of ['{"秘密":','{"x":1,"x":2}',Buffer.from([34,255,34]),Buffer.alloc(4*1024*1024+1,32)]){
    writeFileSync(file,data)
    reject(args)
  }
  writeFileSync(file,JSON.stringify(edit('claude')))
  linkSync(file,join(root,'alias.json'))
  reject(args)
})

test('完全置換CLI　確認待ち0、保留2、入力不正1を区別し実行を許可しない',t=>{
  const {root,file,source}=fixture(t)
  function cli(data){
    writeFileSync(file,data)
    return spawnSync(process.execPath,[join(base,'ai-se.mjs'),'json-preview','claude',root,pin,file],
      {encoding:'utf8',timeout:30000})
  }
  const ok=cli(JSON.stringify(edit('claude')))
  assert.equal(ok.status,0,ok.stderr)
  assert.equal(JSON.parse(ok.stdout).executionAllowed,false)
  const denied=cli(JSON.stringify(edit('claude',name,'{"秘密":')))
  assert.equal(denied.status,2)
  assert.equal(denied.stderr,'')
  assert.deepEqual(JSON.parse(denied.stdout),hold)
  const bad=cli('{"秘密":')
  assert.equal(bad.status,1)
  assert.equal(bad.stdout,'')
  assert.equal(bad.stderr.trim(),invalid)
  assert.equal(readFileSync(source,'utf8'),original)
})

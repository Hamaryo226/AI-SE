import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {generateKeyPairSync,sign} from 'node:crypto'
import * as fs from 'node:fs'
import {digest,loadPolicy,read} from '../src/policy.mjs'
import {respond} from '../src/hook.mjs'
import {checkRequest,keyFingerprint,policyIdentity} from '../src/approval.mjs'
import {inspectDependencies} from '../src/dependencies.mjs'

const save=(path,data)=>fs.writeFileSync(path,JSON.stringify(data))
const example=join(import.meta.dirname,'../examples/dependencies')

function fixture(t) {
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'AI-SE 規約試験-'))
  t.after(()=>temp.remove())
  const outside=fs.realpathSync(temp.path)
  fs.cpSync(example,outside,{recursive:true})
  const root=join(outside,'npm')
  const policies=join(root,'.ai-se/policies')
  const probe=(tool_name,tool_input,adapter='codex',phase='pre')=>respond(adapter,root,adapter==='copilot'?
    {toolName:tool_name,toolArgs:JSON.stringify(tool_input)}:{tool_name,tool_input},phase)
  function blocked(...args){
    const result=probe(...args)
    assert.equal((result.hookSpecificOutput??result).permissionDecision,'deny')
    assert.doesNotMatch(JSON.stringify(result),/SYNTHETIC|fixture\.invalid/)
  }
  const inspect=()=>inspectDependencies(root,join(outside,'catalog.json'))
  return {root,outside,policies,probe,blocked,inspect}
}

test('A01 共通の規約読込で別名のある顧客規約を保留し、復旧後に再照合できる',t=>{
  const {root,outside,policies,probe,blocked,inspect}=fixture(t)
  const source=join(outside,'customer.json')
  const target=join(policies,'customer.json')
  save(source,{classes:['synthetic']})
  fs.linkSync(source,target)
  assert.throws(()=>loadPolicy(root))
  assert.throws(()=>policyIdentity(root))
  blocked('Read',{path:'SYNTHETIC.md'})
  assert.equal(inspect().request,null)
  fs.unlinkSync(target)
  fs.copyFileSync(source,target)
  assert.deepEqual(loadPolicy(root).classes,['synthetic'])
  assert.deepEqual(probe('Read',{path:'SYNTHETIC.md'}),{})
  assert.equal(inspect().matched,true)
})

test('A01 規約ディレクトリがリンクなら中身に依存せず停止する',t=>{
  const {root,outside,policies,blocked,inspect}=fixture(t)
  const moved=join(outside,'moved')
  fs.renameSync(policies,moved)
  fs.symlinkSync(moved,policies,'junction')
  assert.throws(()=>loadPolicy(root))
  blocked('Read',{path:'file.txt'})
  assert.equal(inspect().request,null)
})

test('A05 三つのアダプターで配布資料の読取例外を保護ファイルに適用しない',t=>{
  const {probe,blocked}=fixture(t)
  for(const [product,folder] of [['codex','.agents'],['claude','.claude'],['copilot','.github']]){
    const prefix=folder+'/skills/ai-se-demo/assets/'
    for(const item of ['.env.SYNTHETIC','.npmrc','SYNTHETIC.key','SYNTHETIC.PEM']){
      blocked('read_file',{path:prefix+item},product)
      blocked('Bash',{command:'cat '+prefix+item},product)
    }
    assert.deepEqual(probe('read_file',{path:prefix+'table.csv'},product),{})
    assert.deepEqual(probe('Bash',{command:'cat '+prefix+'table.csv'},product),{})
    blocked('Write',{path:prefix+'table.csv'},product)
  }
})

test('A04 事前検査で差分の移動元と移動先を一貫して検査し、曖昧な見出しを拒否',t=>{
  const {probe,blocked}=fixture(t)
  const patch=dest=>({input:['*** Begin Patch','*** Update File: source.json','*** Move to: '+dest,
    '@@','-{}','+[]','*** End Patch'].join('\n')})
  assert.deepEqual(probe('apply_patch',patch('deliver/会員 一覧.json')), {})
  for(const path of [' .env.SYNTHETIC',' source.json','new.json ','\tname'])blocked('apply_patch',patch(path))
  blocked('apply_patch',{input:'*** Begin Patch\n*** Move to: alone.json\n*** End Patch'})
  blocked('apply_patch',{input:'*** Begin Patch\n*** Delete File: name.txt'})
})

test('A04 事後検査で不明な変更先を正常と報告しない。削除のみは検査不要',t=>{
  const {probe}=fixture(t)
  const post=args=>probe('apply_patch',args,'codex','post')
  const ok='*** Begin Patch\n*** Delete File: demo.json\n*** End Patch'
  assert.deepEqual(post({input:ok}),{})
  for(const args of [{input:'SYNTHETIC'},{input:ok,patch:ok},{input:'*** Move to: name.txt'}]){
    const r=post(args)
    assert.ok(r.hookSpecificOutput?.additionalContext)
    assert.doesNotMatch(JSON.stringify(r),/SYNTHETIC/)
  }
})

test('A05 明示的な親参照の途中でリンクが隠れた場合は保留。通常の相対指定は維持',t=>{
  const {root,outside,probe,blocked}=fixture(t)
  fs.mkdirSync(join(outside,'mapped'))
  fs.symlinkSync(join(outside,'mapped'),join(root,'shortcut'),'junction')
  blocked('Read',{path:'shortcut/../SYNTHETIC'})
  assert.deepEqual(probe('Write',{path:'./doc/local.txt'}),{})
  fs.mkdirSync(join(root,'real'))
  assert.deepEqual(probe('Read',{path:'real/../note.txt'}),{})
})

test('A05 npmロックとカタログの複数リンクを検知し、申請案を作らない',t=>{
  const {outside,root,inspect}=fixture(t)
  for(const path of [join(root,'package-lock.json'),join(outside,'catalog.json')]){
    const alias=join(outside,'alias')
    fs.linkSync(path,alias)
    const r=inspect()
    assert.equal(r.request,null)
    assert.equal(r.matched,false)
    fs.unlinkSync(alias)
    assert.equal(inspect().matched,true)
  }
})

test('A05 npm版3で解釈できない旧式の依存辺を無視しない',t=>{
  const {root,inspect}=fixture(t)
  const path=join(root,'package-lock.json')
  const data=read(path)
  assert.equal(inspect().matched,true)
  data.packages['node_modules/digits'].requires={SYNTHETIC:'1.0.0'}
  save(path,data)
  const r=inspect()
  assert.equal(r.request,null)
  assert.ok(r.findings.some(x=>x.code==='unsupported-entry'))
  assert.doesNotMatch(JSON.stringify(r),/SYNTHETIC/)
})

function authority(t) {
  const {root,outside,policies}=fixture(t)
  save(join(policies,'organization.json'),{classes:['synthetic'],destinations:['https://fixture.invalid']})
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const pem=publicKey.export({type:'spki',format:'pem'})
  const grant={approver:'test',active:true,operations:['send','push'],keyHash:keyFingerprint(pem)}
  const registry=join(outside,'registry.json')
  save(registry,{format:'ai-se/approvers/v1',project:'case',root,policyHash:policyIdentity(root).policyHash,grants:[grant]})
  function run(changes={}) {
    const req={project:'case',operation:'send',target:'https://fixture.invalid/合成',scope:'test',revision:'1',
      classification:'synthetic',...changes}
    const bytes=Buffer.from(JSON.stringify(req))
    const receipt={approver:'test',at:'2026-01-01T00:00:00Z',expires:'2026-01-02T00:00:00Z'}
    const message=JSON.stringify(['ai-se/v2',digest(bytes),policyIdentity(root).policyHash,receipt.approver,receipt.at,receipt.expires])
    receipt.signature=sign(null,Buffer.from(message),privateKey).toString('base64')
    const r=checkRequest(root,bytes,receipt,pem,registry,Date.parse(receipt.at))
    assert.doesNotMatch(JSON.stringify(r),/SYNTHETIC|fixture\.invalid/)
    return r.decision
  }
  return {registry,root,run}
}

test('A01 外部の承認者一覧に案件内の別名があれば保留し、解消後に再照合',t=>{
  const {registry,root,run}=authority(t)
  assert.equal(run(),'verified')
  const alias=join(root,'local.json')
  fs.linkSync(registry,alias)
  assert.equal(run(),'deny')
  fs.unlinkSync(alias)
  assert.equal(run(),'verified')
})

test('A05 署名が合っていても情報区分と送信先原文を再確認する',t=>{
  const {run}=authority(t)
  for(const operation of ['send','push']){
    assert.equal(run({operation}),'verified')
    for(const classification of ['personal','customer','synthetic ',null])assert.equal(run({operation,classification}),'deny')
    for(const target of ['https://fixture.invalid/fi\nle',' https://fixture.invalid/','https:fixture.invalid/','https://fixture.invalid/ab\\cd'])
      assert.equal(run({operation,target}),'deny')
  }
})

test('A04 編集後の引数または作業場所が曖昧なら検査済みにしない',t=>{
  const {root,outside,probe}=fixture(t)
  const path='valid.json'
  save(join(root,path),{})
  assert.deepEqual(probe('Write',{path},'claude','post'),{})
  const normal={tool_name:'Write',tool_input:{path}}
  for(const event of [
    {...normal,tool_input:{path,filePath:'SYNTHETIC.json'}},
    {...normal,toolArgs:JSON.stringify({path})},
    {...normal,toolName:'Edit'},
    {...normal,cwd:outside,tool_input:{path:join(root,path)}}
  ]){
    const r=respond('claude',root,event,'post')
    assert.ok(r.hookSpecificOutput?.additionalContext)
    assert.doesNotMatch(JSON.stringify(r),/SYNTHETIC/)
  }
})

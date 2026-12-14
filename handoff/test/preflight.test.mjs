import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {digest} from '../../refreshed/src/policy.mjs'
import {base} from '../../refreshed/src/distribution.mjs'
import {preflight,screen} from '../preflight.mjs'

const root=join(base,'relay/examples'),dir=join(base,'examples/story')
const current=fs.readFileSync(join(dir,'tests-5.json'))
const before=fs.readFileSync(join(dir,'tests-4.json'))
const hash=path=>digest(fs.readFileSync(path))
const args=[dir,join(dir,'history.json'),join(root,'checkpoint.json'),
  '2ca0fc620b692254ac8fb9283f61095e7e7675a4bbd835ed426e7b9cd2c94269',join(root,'spec.json')]
function fixture(t){
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'交代 証拠-'))
  t.after(()=>temp.remove())
  const folder=fs.realpathSync(temp.path)
  fs.cpSync(join(root,'observed'),folder,{recursive:true})
  const change=(file,field,value)=>{
    const path=join(folder,file+'.json')
    const packet=JSON.parse(fs.readFileSync(path))
    packet.sections[field]=value
    fs.writeFileSync(path,JSON.stringify(packet,null,2)+'\n')
  }
  return {folder,change,check:()=>preflight(...args,folder)}
}
test('既存草案を保持し、提案計画の指紋が後続の固定計画と一致する',t=>{
  const {check,folder}=fixture(t)
  const snapshot=()=>fs.readdirSync(folder).map(k=>hash(join(folder,k)))
  const before=snapshot(),report=check()
  assert.equal(report.proposedPlanHash,hash(join(root,'plan.json')))
  assert.equal(report.status,'review-required')
  assert.equal(report.executionAllowed,false)
  assert.equal(report.contentVerified,false)
  assert.deepEqual(snapshot(),before)
})
test('空に近い仮記号、未記入表記、指紋だけの欄は保留し、不足箇所を返す',t=>{
  const {check,change}=fixture(t)
  for(const text of ['？？','…','ＴＢＤ。','未記入','N/A','TODO:',digest(current)]){
    change('backend--qa','risk',text)
    assert.deepEqual(check().findings,[{from:'backend',to:'qa',field:'risk',reason:'placeholder'}])
  }
  change('backend--qa','risk','未確認の年度末に再試験を要する')
  assert.equal(check().findings.length,0)
})
test('現行と旧版を併記しても旧原票の名称と指紋を検出する',t=>{
  const {check,change}=fixture(t)
  for(const text of ['旧版tests-4.json、現行tests-5.json','TESTS-4.JSON 参照',digest(before).toUpperCase()+' 旧版']){
    change('backend--qa','observations',text+' '+digest(current))
    assert.equal(check().flagged,1)
  }
  change('backend--qa','observations','tests-5.jsonを確認')
  for(const text of ['確認した','old-tests-5.json','tests-5.json.bak','tests-5.jsonx']){
    change('qa--human-acceptance','evidence',text)
    assert.equal(check().findings[0].reason,'no-current-test')
  }
  change('qa--human-acceptance','evidence','原票 '+digest(current))
  assert.equal(check().flagged,0)
})
test('CLI は根拠不明を終了2、指紋不一致を終了1にし入力値を表示しない',t=>{
  const {folder,change}=fixture(t)
  const cli=(list)=>spawnSync(process.execPath,[join(import.meta.dirname,'../preflight.mjs'),...list,folder],
    {encoding:'utf8',cwd:folder})
  assert.equal(cli(args).status,0)
  change('qa--human-acceptance','evidence','限定試験の参考資料')
  const r=cli(args)
  assert.equal(r.status,2)
  assert.doesNotMatch(r.stdout,/限定試験/)
  const invalid=cli(args.with(3,'0'.repeat(64)))
  assert.equal(invalid.status,1)
  assert.equal(invalid.stdout,'')
  assert.ok(!invalid.stderr.includes(folder))
})
test('草案の欠落・読取中断・同じ人数の別内容を記録前の確認で区別する',t=>{
  const {folder,check,change}=fixture(t)
  const pin=check().proposedPlanHash
  change('backend--qa','result','別の合成4件を表示')
  assert.notEqual(check().proposedPlanHash,pin)
  fs.unlinkSync(join(folder,'backend--qa.json'))
  assert.throws(check)
  assert.throws(()=>screen({},{current:[],prior:[]}))
})

test('同名の別パスと原票名に続く句点を区別し、旧版との混在を保留する',t=>{
  const {check,change}=fixture(t)
  const use=text=>change('qa--human-acceptance','evidence',text)
  for(const text of ['archive/tests-5.json','archive\\tests-5.json','tests-5.json/child']){
    use(text)
    assert.equal(check().findings[0].reason,'no-current-test')
  }
  use('tests-5.json.')
  assert.deepEqual(check().findings,[])
  use('tests-4.json. tests-5.json')
  assert.equal(check().findings[0].reason,'earlier-file')
})
test('最新結果が未提出なら該当するQAの根拠だけを保留',()=>{
  const sources={test:null,current:[{sha256:digest(current)}]}
  const input={p:{from:'qa',to:'human-acceptance',sections:{evidence:'試験の実行待ち'}}}
  assert.equal(screen(input,sources).findings[0].reason,'no-current-test')
  input.p.from='backend'
  input.p.to='qa'
  assert.equal(screen(input,sources).findings.length,0)
})

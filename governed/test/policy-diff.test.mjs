import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {cpSync,existsSync,mkdirSync,mkdtempDisposableSync,readFileSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const cli=join(import.meta.dirname,'..','ai-se.mjs')
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const organization={
  commands:['demo-private-a','demo-private-b'],destinations:['https://demo-private.invalid'],
  classes:['demo-private-data'],packages:['demo-private-lib@1.0.0'],
  denyTools:['Demo-Private-Tool'],parallel:'needed'
}
const sensitive=/demo-private|"(?:needed|off|active)"/i

function run(code,...args){
  const {status,stdout,stderr,error}=spawnSync(process.execPath,[cli,...args],{encoding:'utf8'})
  assert.ifError(error)
  assert.doesNotMatch(stdout+stderr,sensitive)
  assert.equal(status,code,stderr||stdout)
  if(code===1)return
  const result=JSON.parse(stdout)
  assert.doesNotMatch(JSON.stringify(result),sensitive)
  if(args[0]!=='identity'){
    assert.equal(result.approvalTransferred,false)
    assert.equal(result.executionAllowed,false)
    assert.equal(result.humanAcceptance,'pending')
  }
  return result
}

function fixture(t,layers={}){
  const area=mkdtempDisposableSync(join(tmpdir(),'規約 差分-'))
  t.after(()=>area.remove())
  const dir=join(area.path,'sample'),file=join(area.path,'基準.json')
  const folder=join(dir,'.ai-se','policies')
  mkdirSync(folder,{recursive:true})
  function replace(layer,value){
    const path=join(folder,layer+'.json')
    if(value===undefined)unlinkSync(path)
    else writeFileSync(path,typeof value==='string'?value:JSON.stringify(value))
  }
  for(const [layer,value] of Object.entries({organization,...layers}))replace(layer,value)
  const {sha256,policyHash}=run(0,'policy-snapshot',dir,file)
  const bytes=readFileSync(file)
  assert.equal(sha256,digest(bytes))
  assert.doesNotMatch(bytes.toString(),sensitive)
  assert.doesNotMatch(JSON.stringify(JSON.parse(bytes)),sensitive)
  function compare(status,{changedLayers=[],edited=changedLayers,changedFields=[],effectiveChanges=[],
    conflicts=[],added=[],cleared=[]}={}){
    const report=run(status==='hold'?2:0,'policy-diff',dir,file,sha256)
    assert.equal(report.status,status)
    assert.equal(report.baseline,policyHash)
    assert.equal(report.policyHash,run(0,'identity',dir).policyHash)
    for(const [key,expected] of Object.entries({edited,changedLayers,changedFields,effectiveChanges,conflicts,added,cleared})){
      assert.deepEqual(report[key].toSorted(),expected.toSorted(),key)
    }
    assert.deepEqual(readFileSync(file),bytes)
  }
  return {dir,file,bytes,sha256,policyHash,replace,compare}
}

test('A01 基準の指紋と案件の規約版を独立に照合し、同一でも承認は持ち越さない',t=>{
  const {dir,policyHash,compare}=fixture(t)
  assert.match(policyHash,/^[0-9a-f]{64}$/)
  assert.equal(policyHash,run(0,'identity',dir).policyHash)
  compare('same')
})

test('A01 整形のみ、項目と一覧の順序・重複・禁止ツールの大小文字のみは同等',t=>{
  const {replace,compare}=fixture(t)
  replace('organization',JSON.stringify(organization,null,2)+'\n')
  compare('equivalent',{edited:['organization']})
  replace('organization',{
    parallel:'needed',...organization,commands:['demo-private-b','demo-private-a','demo-private-a'],
    denyTools:['demo-private-tool']
  })
  compare('equivalent',{edited:['organization']})
  replace('organization',organization)
  compare('same')
})

test('A01 実効値が変わった全項目を報告し、新旧の規約値は開示しない',t=>{
  const {replace,compare}=fixture(t)
  replace('organization',{
    commands:[],destinations:['https://new.demo-private.invalid'],classes:[],
    packages:['demo-private-next@2.0.0'],denyTools:[],parallel:'off'
  })
  const fields=Object.keys(organization)
  compare('hold',{changedLayers:['organization'],changedFields:fields.map(k=>'organization.'+k),effectiveChanges:fields})
})

test('A01 顧客の制限で実効値に現れない組織の変更も保留',t=>{
  const customer={commands:['demo-private-a'],parallel:'off'}
  const {replace,compare}=fixture(t,{customer})
  replace('organization',{...organization,...customer})
  compare('hold',{changedLayers:['organization'],changedFields:['organization.commands','organization.parallel']})
})

test('A01 空の階層の追加と削除をそれぞれ保留',t=>{
  const {replace,compare}=fixture(t,{sprint:{}})
  replace('project',{})
  compare('hold',{changedLayers:['project']})
  replace('project',undefined)
  replace('sprint',undefined)
  compare('hold',{changedLayers:['sprint']})
})

test('A01 競合の発生・継続・解消を区別し、いずれも保留',t=>{
  const customer={packages:[...organization.packages,'demo-private-extra@3.0.0']}
  const conflicts=['customer.packages']
  const {replace,compare}=fixture(t)
  replace('customer',customer)
  compare('hold',{changedLayers:['customer'],changedFields:conflicts,conflicts,added:conflicts})
  const existing=fixture(t,{customer})
  existing.compare('hold',{conflicts})
  existing.replace('customer',undefined)
  existing.compare('hold',{changedLayers:['customer'],changedFields:conflicts,cleared:conflicts})
})

test('A01 規約が同じ別案件・基準の上書き・指紋違い・改ざん・不正な基準を拒否',t=>{
  const {dir,file,bytes,sha256}=fixture(t)
  const copy=dir+'-copy'
  cpSync(dir,copy,{recursive:true})
  run(1,'policy-diff',copy,file,sha256)
  run(1,'policy-snapshot',dir,file)
  assert.deepEqual(readFileSync(file),bytes)
  run(1,'policy-diff',dir,file,'0'.repeat(64))
  writeFileSync(file,bytes.toString()+'\n')
  run(1,'policy-diff',dir,file,sha256)
  writeFileSync(file,'{}')
  run(1,'policy-diff',dir,file,digest('{}'))
})

test('A01 原本に重複キーや不正な規約値があれば比較と新規保存を拒否',t=>{
  const {dir,file,sha256,replace}=fixture(t)
  const output=file+'.new.json'
  for(const raw of ['{"commands":[],"commands":["demo-private-a"]}',{parallel:'demo-private-mode'}]){
    replace('organization',raw)
    run(1,'policy-diff',dir,file,sha256)
    run(1,'policy-snapshot',dir,output)
    assert.equal(existsSync(output),false)
  }
})

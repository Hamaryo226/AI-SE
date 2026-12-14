import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {sha} from '../audit/package.mjs'
import {recover} from './recovery.mjs'

const report=await recover()
const old=Array.from({length:15},(_,i)=>'0.'+(i+1)+'.0')
const recent=[5,9,11,14,15,17,19,25,29,35].map(n=>'0.16.'+n)
const versions=[...old,...recent]

test('REC-045 全7構成で25版を順に適用し、次の更新に直前の版を引き継ぐ',()=>{
  assert.equal(report.release,'0.16.35')
  assert.equal(report.productExecution,false)
  assert.deepEqual(Object.keys(report.archives),versions)
  assert.deepEqual(report.tests.map(t=>t.products.join('+')),[
    'codex','claude','codex+claude','copilot','codex+copilot','claude+copilot','codex+claude+copilot'
  ])
  for(const {results} of report.tests){
    assert.equal(results.length,32)
    const updates=results.filter(r=>r.op==='install'||r.op==='update')
    assert.deepEqual(updates.map(r=>[r.op,r.version,r.previous]),
      versions.map((v,i)=>[i?'update':'install',v,versions[i-1]??null]))
    for(const r of results.slice(0,-1)){
      assert.equal(r.filesMatch,true)
      assert.match(r.ledger,/^[a-f0-9]{64}$/)
      assert.match(r.payload,/^[a-f0-9]{64}$/)
    }
    assert.equal(new Set(updates.map(r=>r.ledger)).size,25)
  }
})

test('REC-046・047 旧版と現行版の各折り返しで2回の復帰とファイルの同一性を確認',()=>{
  for(const {results} of report.tests){
    for(const [i,first,last] of [[15,'0.14.0','0.15.0'],[26,'0.16.25','0.16.29'],[29,'0.16.29','0.16.35']]){
      assert.deepEqual(results.slice(i,i+2).map(r=>[r.op,r.version,r.previous]),[
        ['rollback',first,last],['rollback',last,first]
      ])
      assert.equal(results[i].payload,results[i-2].payload)
      assert.equal(results[i+1].payload,results[i-1].payload)
      assert.notEqual(results[i].ledger,results[i-1].ledger)
      assert.equal(results[i+1].ledger,results[i-1].ledger)
    }
    // Include a rollback with changed content in addition to ledger transitions.
    assert.equal(results[13].payload,results[14].payload)
    assert.notEqual(results[16].payload,results[17].payload)
    assert.notEqual(results[25].payload,results[26].payload)
    assert.notEqual(results[26].payload,results[27].payload)
    assert.equal(results[27].payload,results[28].payload)
  }
})

test('REC-048 解除後の全ファイルの指紋が原本4点と一致し、台帳がない',()=>{
  const original='ca66e106292748abadb0de57506e4ff04be64c58d9879171ff190378eaafa812'
  for(const t of report.tests){
    assert.equal(t.originalRestored,true)
    assert.equal(t.original,original)
    assert.equal(t.restored,original)
    assert.deepEqual(t.results.at(-1),{op:'uninstall',version:null,previous:null,
      filesMatch:false,payload:original,ledger:null})
  }
  assert.equal(sha(JSON.stringify(report,null,2)+'\n'),'32fd59004b221441318fa6d0e7715e69f36913df28c852199acf1bc246fdb159')
})

test('一時コピーの先頭版に1バイト追加すると展開前に拒否し報告を発行しない',()=>{
  const temp=fs.mkdtempDisposableSync(join(tmpdir(),'版照合-'))
  try{
    const zip='AI-SE-0.1.0-preview.zip'
    for(const key of ['chain/recovery.mjs','audit/package.mjs',zip]){
      const out=join(temp.path,key)
      fs.mkdirSync(dirname(out),{recursive:true})
      fs.copyFileSync(join(dirname(import.meta.dirname),key),out)
    }
    fs.appendFileSync(join(temp.path,zip),'\n')
    const child=spawnSync(process.execPath,['chain/recovery.mjs'],{cwd:temp.path,encoding:'utf8'})
    assert.equal(child.status,1)
    assert.match(child.stderr,/検証対象外のZIP 0\.1\.0/)
    assert.equal(child.stdout,'')
  }finally{temp.remove()}
})

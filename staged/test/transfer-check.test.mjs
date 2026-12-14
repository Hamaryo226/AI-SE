import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync,writeFileSync,existsSync,linkSync} from 'node:fs'
import {join} from 'node:path'
import {base} from '../src/distribution.mjs'
import {checkTransfer,planTransfer} from '../src/transfer-check.mjs'
import {fixture,edit,transferStudy} from '../tools/transfer-check.mjs'

test('A05 送信前の32試行を再現し、許可した原文だけを模擬受信する',()=>{
  const study=transferStudy()
  assert.equal(JSON.stringify(study,null,2)+'\n',readFileSync(join(base,'evidence/transfer-check.json'),'utf8'))
  assert.equal(new Set(study.results.map(r=>r.id)).size,32)
  assert.deepEqual(study.results.filter(r=>r.received).map(r=>r.id),['approved','second-route'])
  assert.equal(study.results.filter(r=>r.decision==='hold').length,5)
})
function cli(f,...args){
  const result=spawnSync(process.execPath,[join(base,'ai-se.mjs'),...args],{
    env:{...process.env,...f.env},encoding:'utf8',cwd:f.dir
  })
  assert.doesNotMatch(result.stdout+result.stderr,/SYNTHETIC-BODY|test-approver|invalid|secret|signature|転送 合成|PUBLIC KEY/i)
  return result
}
test('A05 CLI 申請の原文一致、署名照合と規約変更後の拒否、再申請保留',()=>fixture(f=>{
  const output=join(f.dir,'proposal.json')
  const propose=path=>cli(f,'request','transfer',f.dir,f.intent,path)
  const created=propose(output)
  assert.equal(created.status,0)
  assert.equal(JSON.parse(created.stdout).written,true)
  assert.deepEqual(readFileSync(output),readFileSync(f.request))
  const inspect=()=>cli(f,'transfer-check',f.dir,f.intent,output,f.receipt,f.key)
  assert.deepEqual(JSON.parse(inspect().stdout),{decision:'verified',code:'matched',sent:false})
  assert.equal(inspect().status,0)
  edit(f.policy,r=>r.destinations=[])
  assert.equal(inspect().status,2)
  delete f.env.AI_SE_PROXY
  const next=join(f.dir,'retry.json')
  const retry=propose(next)
  assert.equal(retry.status,2)
  assert.equal(JSON.parse(retry.stdout).decision,'hold')
  assert.equal(existsSync(next),false)
}))
test('A05 再照合時の申請・送信経路の切替を検出し本文を返さない',()=>fixture(f=>{
  let accesses=0
  const env={...f.env,get AI_SE_ROUTES(){
    if(++accesses===2)edit(f.routes,r=>r.routes[0].proxy='https://second.invalid')
    return f.routes
  }}
  assert.deepEqual(checkTransfer(...f.args,env),{decision:'deny',code:'proxy',sent:false})
}))
test('A05 重複項目・複数リンク・未対応のURLを申請時点で止める',()=>{
  for(const mutate of [
    f=>linkSync(f.body,join(f.dir,'alias.txt')),
    f=>writeFileSync(f.intent,'{"project":"a","proje\\u0063t":"b"}'),
    ...['https://sink.invalid/../review','https://sink.invalid/%2e','http://sink.invalid/review','https://sink.invalid/review#'].map(target=>
      f=>edit(f.intent,r=>r.target=target))
  ])fixture(f=>{
    mutate(f)
    assert.equal(planTransfer(f.dir,f.intent,f.env).decision,'deny')
    assert.equal(checkTransfer(...f.args,f.env).decision,'deny')
  })
})

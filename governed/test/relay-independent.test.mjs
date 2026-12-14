// Exercise the public CLI with isolated copies of the two synthetic examples.
// Keep both pins outside the inputs that a test can replace.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {checkpoint} from '../src/continuity.mjs'

const pin=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const read=file=>JSON.parse(readFileSync(file))
const save=(file,data)=>writeFileSync(file,JSON.stringify(data))
const cli=join(import.meta.dirname,'../ai-se.mjs')

function fixture(t,{previous=false}={}){
  const work=mkdtempSync(join(tmpdir(),'relay-independent-'))
  t.after(()=>rmSync(work,{recursive:true,force:true}))
  const story=join(work,'story'),examples=join(work,'examples')
  cpSync(join(import.meta.dirname,'../examples/story'),story,{recursive:true})
  cpSync(join(import.meta.dirname,'../relay/examples'),examples,{recursive:true})
  const history=join(story,'history.json'),memo=previous?join(work,'previous.json'):join(examples,'checkpoint.json')
  const spec=join(examples,'spec.json'),plan=join(examples,'plan.json')
  const folder=join(examples,'observed'),current=join(folder,'current.json')
  if(previous){
    const log=read(history)
    log.revisions.pop()
    save(history,log)
    checkpoint(story,history,memo)
    const previousSpec=read(spec)
    previousSpec.checkpoint=pin(memo)
    previousSpec.items.find(row=>row.id==='DISPLAY').patch=read(memo).unapplied.sha256
    save(spec,previousSpec)
  }
  const checkpointPin=pin(memo),planPin=pin(plan)
  function run(command,expectedStatus){
    const args=[command,story,history,memo]
    if(command==='inspect')args.push(planPin,plan)
    else args.push(checkpointPin,spec)
    if(command!=='template')args.push(folder)
    const {status,stdout,stderr,error}=spawnSync(process.execPath,[cli,'relay',...args],{
      cwd:work,encoding:'utf8',timeout:15000
    })
    assert.ifError(error)
    assert.equal(status,expectedStatus,command+' '+stderr)
    if(status===1){
      assert.equal(stdout,'')
      assert.match(stderr,/引き継ぎを停止/)
      assert.ok(!stderr.includes(work)&&!stderr.includes('PRIVATE-SAMPLE'))
    }else{
      assert.equal(stderr,'')
      return JSON.parse(stdout)
    }
  }
  return {story,history,memo,spec,folder,current,plan,run}
}

test('競合と依存項目だけを保留。別案を取り除いても実帳票と独立レビューは未確認',t=>{
  const {run,current,plan}=fixture(t)
  assert.deepEqual(run('record',0),read(plan))
  const before=pin(current),first=run('inspect',2)
  assert.equal(pin(current),before)
  assert.deepEqual(first.inspect,['TERMS'])
  assert.deepEqual(first.hold.map(row=>row.id),['DISPLAY','PRINT'])
  const now=read(current)
  now.items=now.items.filter(row=>row.owner!=='dev-2')
  save(current,now)
  const second=run('inspect',2)
  assert.deepEqual(second.inspect,['DISPLAY','PRINT','TERMS'])
  assert.deepEqual(second.hold,[])
  assert.equal(second.readiness,'hold')
  assert.equal(second.attention.independentReview,'pending')
  assert.equal(second.attention.unverified,1)
  assert.equal(second.attention.testOwnersUnknown,5)
  assert.equal(second.humanAcceptance,'pending')
  for(const key of ['executionAllowed','approvalTransferred','deliveryVerified','startNextSprint'])
    assert.equal(second[key],false)
})

test('観測前の雛形は全件保留。差分なしの項目も現況の差分欄を省略すると保留',t=>{
  const {run,current}=fixture(t)
  const observed=read(current)
  save(current,run('template',0).current)
  const unknown=run('inspect',2)
  assert.deepEqual(unknown.inspect,[])
  assert.deepEqual(unknown.hold.map(row=>row.id),['DISPLAY','PRINT','TERMS'])
  observed.items=observed.items.filter(row=>row.owner!=='dev-2')
  delete observed.items.find(row=>row.id==='TERMS').patch
  save(current,observed)
  const partial=run('inspect',2)
  assert.deepEqual(partial.inspect,['DISPLAY','PRINT'])
  assert.deepEqual(partial.hold,[{id:'TERMS',reasons:['差分不明']}])
})

test('旧試験原票を最新の名前で置いても、台帳の参照先を戻しても取り込まない',t=>{
  const {story,history,run}=fixture(t)
  const latest=join(story,'tests-5.json'),saved=readFileSync(latest)
  cpSync(join(story,'tests-4.json'),latest)
  run('inspect',1)
  writeFileSync(latest,saved)
  const log=read(history),attempts=log.revisions.at(-1).ledger.attempts
  attempts.at(-1).results=attempts.at(-2).results
  save(history,log)
  run('template',1)
})

test('同じ項目名でも別案件・旧改訂・担当交代の現況を拒否する',t=>{
  const {current,run}=fixture(t)
  const original=read(current)
  for(const key of ['scopeHash','revision','head']){
    const changed=structuredClone(original)
    changed.context[key]='0'.repeat(64)
    save(current,changed)
    run('inspect',1)
  }
  original.actors.qa='other-qa'
  save(current,original)
  run('inspect',1)
})

test('記録前から受け手ごとの必須欄と宛先を検査し、記録後は同じ形式の本文差し替えも拒否',t=>{
  const {folder,run}=fixture(t)
  const file=join(folder,'backend--reviewer.json'),packet=read(file)
  const qa=read(join(folder,'backend--qa.json'))
  assert.ok('result' in qa.sections&&!('result' in packet.sections))
  for(const changed of [
    {...packet,recipient:qa.recipient},
    {...packet,sections:qa.sections},
    {...packet,sections:{...packet.sections,result:'PRIVATE-SAMPLE'}},
    {...packet,sections:{...packet.sections,reproduce:'　'}}
  ]){
    save(file,changed)
    run('record',1)
  }
  packet.sections.observations='PRIVATE-SAMPLE'
  save(file,packet)
  run('inspect',1)
})

test('依存先を変更した計画に以前の草案を流用しない',t=>{
  const {spec,run}=fixture(t)
  run('record',0)
  const changed=read(spec)
  changed.items.find(row=>row.id==='PRINT').needs=[]
  save(spec,changed)
  run('template',0)
  run('record',1)
})

test('基準ファイル外でも未反映差分を持つ担当者は独立レビューを兼任できない',t=>{
  const {spec,run}=fixture(t)
  const changed=read(spec),extra=changed.items.find(row=>row.id==='PRINT')
  extra.patch='a'.repeat(64)
  extra.owner=changed.actors.reviewer
  save(spec,changed)
  run('template',1)
})

test('QAからの引き継ぎだけを選んでも、台帳にある変更者は受入責任者を兼任できない',t=>{
  const {spec,run}=fixture(t)
  const changed=read(spec)
  changed.senders=['qa']
  const developer=changed.actors.backend
  delete changed.actors.backend
  delete changed.actors.reviewer
  save(spec,changed)
  const {packets}=run('template',0)
  assert.deepEqual(Object.keys(packets),['qa--human-acceptance.json'])
  changed.actors['human-acceptance']=developer
  save(spec,changed)
  run('template',1)
})

test('独立レビュー済みの版では、今回の担当表にレビュー役がなくてもQAとの兼任を防ぐ',t=>{
  const {memo,spec,run}=fixture(t,{previous:true})
  const {review}=read(memo)
  assert.equal(review.status,'recorded')
  const changed=read(spec)
  changed.senders=['qa']
  delete changed.actors.backend
  delete changed.actors.reviewer
  save(spec,changed)
  run('template',0)
  changed.actors.qa=review.reviewer
  save(spec,changed)
  run('template',1)
})

test('引き継ぎの後に確認者自身が追加した変更を現況から検出する',t=>{
  const {run,current}=fixture(t)
  const now=read(current), alternative=now.items.at(-1)
  assert.equal(alternative.owner,'dev-2')
  run('inspect',2)
  for(const key of ['reviewer','qa','human-acceptance']){
    alternative.owner=now.actors[key]
    save(current,now)
    run('inspect',1)
    // 新規項目として登録した案も、同じ独立性の条件を適用する。
    save(current,{...now,items:[...now.items.slice(0,-1),{...alternative,id:'NEW'}]})
    run('inspect',1)
  }
  alternative.owner='dev-2'
  save(current,now)
  run('inspect',2)
})

test('統合CLIのヘルプ・計画の指紋と、誤った引数の秘匿を確認する',t=>{
  const {plan}=fixture(t)
  const command=(...args)=>spawnSync(process.execPath,[cli,'relay',...args],{encoding:'utf8',timeout:15000})
  const help=command('--help')
  assert.equal(help.status,0)
  for(const name of ['hash','template','record','inspect'])assert.ok(help.stdout.includes('relay '+name+' '))
  const hash=command('hash',plan)
  assert.equal(hash.status,0)
  assert.equal(hash.stdout.trim(),pin(plan))
  for(const args of [['hash','--apply'],['--help','PRIVATE-SAMPLE'],['hash',plan+'-PRIVATE-SAMPLE']]){
    const error=command(...args)
    assert.equal(error.status,1)
    assert.equal(error.stdout,'')
    assert.match(error.stderr,/引き継ぎを停止/)
    assert.doesNotMatch(error.stderr,/PRIVATE-SAMPLE|plan\.json/)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {routes,checkActors,deferred} from '../routes.mjs'

// Derived separately from the Japanese recipient clauses, including the
// generic implementation role resolved to both participating specialties.
const clauses = {
  analyst:['要件定義担当','requirements'],
  api:['連携担当へ.*QAへ','human-integration qa'],
  architect:['設計責任者.*承認済みの境界.*DB、API、インフラ','human-design database api infrastructure'],
  backend:['QAと独立レビュー','qa reviewer'],
  compliance:['規約管理者','human-policy'],
  database:['設計責任者と運用担当','human-design sre'],
  'delivery-check':['文書担当.*人間の確認者','writer human-check'],
  frontend:['QAと独立レビュー','qa reviewer'],
  'incident-analyst':['運用責任者.*QAへ','human-operations-lead qa'],
  infrastructure:['SREとリリース担当','sre release-manager'],
  pm:['人間の責任者.*PMOとスクラムマスター','human-project pmo scrum'],
  pmo:['PMへ','pm'],
  qa:['人間の受入責任者','human-acceptance'],
  'release-manager':['人間のリリース責任者','human-release'],
  requirements:['設計・テスト担当','architect test-designer'],
  reviewer:['実装担当と人間の確認者','backend frontend human-check'],
  scrum:['人間の担当者.*実装・QA','human-plan backend frontend qa'],
  security:['人間の管理担当','human-admin'],
  'skill-designer':['評価担当','skill-evaluator'],
  'skill-evaluator':['人間の採用判断者.*改善担当','human-adoption skill-maintainer'],
  'skill-maintainer':['評価担当.*人間の管理者','skill-evaluator human-skill-admin'],
  sre:['運用担当','human-operations'],
  'test-designer':['QAへ','qa'],
  writer:['納品物確認担当','delivery-check']
}
const senders=Object.keys(clauses)
const recipients=role=>clauses[role][1].split(' ')
const edges=senders.flatMap(from=>recipients(from).map(to=>[from,to]))
function roster(sources=senders){
  const keys=[...new Set([...sources,...sources.flatMap(recipients)])]
  return Object.fromEntries(keys.map((k,i)=>[k,'id-'+i]))
}

test('全24原文の版と引き継ぎ節から、必須宛先・保留宛先を突合する',()=>{
  const root=new URL('../../preview/',import.meta.url)
  const index=JSON.parse(readFileSync(new URL('src/payload.json',root)))
  const files=readdirSync(new URL('roles/',root)).filter(n=>n.endsWith('.md')).sort()
  assert.equal(files.length,24)
  assert.deepEqual(files,senders.map(s=>'ai-se-'+s+'.md').sort())
  assert.deepEqual(Object.keys(routes).sort(),[...senders].sort())
  assert.equal(edges.length,44)
  assert.ok(Object.isFrozen(routes))
  for(const role of senders){
    const path='roles/ai-se-'+role+'.md'
    const source=readFileSync(new URL(path,root))
    assert.equal(createHash('sha256').update(source).digest('hex'),index[path])
    const sections=source.toString().split('## 引き継ぎ')
    assert.equal(sections.length,2)
    assert.match(sections[1],new RegExp(clauses[role][0]))
    assert.deepEqual(Object.keys(routes[role]).sort(),recipients(role).sort())
    assert.ok(Object.isFrozen(routes[role]))
    for(const fields of Object.values(routes[role])){
      assert.ok(fields.length>0&&Object.isFrozen(fields))
      assert.equal(fields.length,new Set(fields).size)
      for(const key of fields)assert.match(key,/^[a-z]+(?:-[a-z]+)*$/)
    }
  }
  assert.deepEqual(edges.filter(([f,t])=>deferred(f,t)),[
    ['architect','database'],['architect','api'],['architect','infrastructure']
  ])
})

test('レビュー資料は観測と実装者の判定を分離し、最終評価の正解を調整用へ渡さない',()=>{
  for(const role of ['backend','frontend']){
    const {reviewer,qa}=routes[role]
    for(const key of ['requirement','baseline','change','environment','reproduce','observations','risk'])
      assert.ok(reviewer.includes(key),key)
    assert.ok(!reviewer.includes('result')&&qa.includes('result'))
  }
  assert.deepEqual(routes['skill-evaluator']['skill-maintainer'],['training-case','reproduce'])
  assert.deepEqual(routes['test-designer'].qa,['criterion','tests','expected-basis','uncovered'])
  assert.deepEqual(routes.qa['human-acceptance'],['unmet','evidence','risk','retest'])
  assert.deepEqual(routes['release-manager']['human-release'],['prerequisites','unmet','continue','stop','recovery'])
})

test('全員と単独役割別の最小担当表。各欄の欠落と余計な宛先を拒否する',()=>{
  const full=roster()
  assert.equal(Object.keys(full).length,37)
  assert.equal(checkActors(full),true)
  for(const origin of senders){
    const active=[origin]
    const actors=roster(active)
    assert.equal(checkActors(actors,active),true)
    assert.throws(()=>checkActors({...actors,extra:'unused'},active))
    for(const key of Object.keys(actors)){
      const missing={...actors}
      delete missing[key]
      assert.throws(()=>checkActors(missing,active))
      assert.throws(()=>checkActors({...actors,[key]:''},active))
    }
  }
})

test('設計確定待ちの受け手は未定のまま記録できる。送信元、通常の受け手は未定不可',()=>{
  const design={...roster(['architect']),database:null,api:null,infrastructure:null}
  assert.equal(checkActors(design,['architect']),true)
  assert.equal(deferred('architect','api'),true)
  assert.throws(()=>checkActors({...design,'human-design':null},['architect']))
  assert.throws(()=>checkActors({...roster(['architect','api']),api:null},['architect','api']))
  assert.throws(()=>checkActors({...roster(),database:null}))
})

test('役割を変えた自己引き継ぎ、および人間の判断先への専門担当の流用は不可',()=>{
  for(const [from,to] of edges){
    const actors=roster([from])
    actors[to]=actors[from]
    assert.throws(()=>checkActors(actors,[from]),from+' '+to)
  }
  const actors=roster()
  assert.throws(()=>checkActors({...actors,'human-acceptance':actors.backend}))
  assert.equal(checkActors({...actors,'human-check':actors['human-plan']}),true)
})

test('従来の10組とバックエンドのセキュリティ審査の独立性を全体・部分担当表で維持する',()=>{
  for(const [a,b] of [
    ['frontend','reviewer'],['backend','reviewer'],['api','reviewer'],
    ['frontend','test-designer'],['backend','test-designer'],
    ['frontend','security'],['qa','reviewer'],['writer','delivery-check'],
    ['skill-designer','skill-evaluator'],['skill-maintainer','skill-evaluator'],
    ['backend','security']
  ])for(const selected of [senders,[a,b]]){
    const actors=roster(selected)
    assert.throws(()=>checkActors({...actors,[a]:actors[b]},selected),/独立担当者/)
  }
  const actors=roster(['scrum','security'])
  assert.throws(()=>checkActors({...actors,security:actors.backend},['scrum','security']))
  const ok=roster()
  assert.equal(checkActors({...ok,frontend:ok.backend}),true)
})

test('不正な役割・担当者ID、隠し欄、継承欄、値取得関数を拒否し入力を実行しない',()=>{
  const ok=roster()
  for(const invalid of [[],['qa','qa'],['unknown'],['constructor'],['__proto__'],[[]],['human-check'],null,'pm',new Array(1)])
    assert.throws(()=>checkActors(ok,invalid))
  for(const invalid of [false,[],null,{},Object.create(ok),Object.assign([],ok),
    {...ok,[Symbol()]:1},Object.defineProperty({...ok},'hidden',{value:'x'})])
    assert.throws(()=>checkActors(invalid))
  let called=false
  const getter=Object.defineProperty({...ok},'writer',{get(){called=true;return 'other'}})
  assert.throws(()=>checkActors(getter))
  assert.equal(called,false)
  for(const id of [null,true,{},[],1,'','A','1-a','-a','a_','a ','a\n','ａ','a'.repeat(41)])
    assert.throws(()=>checkActors({...ok,writer:id}))
  for(const id of ['a','a-1','a'.repeat(40)])assert.equal(checkActors({...ok,writer:id}),true)
})

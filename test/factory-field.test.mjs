import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {base,deploy} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {createCandidate} from '../src/factory.mjs'
import {revise} from '../src/revision.mjs'
import {replay} from '../examples/reservation/check.mjs'
import {inspectSkill} from '../src/skill-review.mjs'
const work=join(base,'evidence/factory-v5')
const tmp=t=>{
  const path=fs.mkdtempDisposableSync(join(tmpdir(),'業務 試行-'))
  t.after(()=>path.remove())
  return path.path
}
test('A09 在庫引当の旧処理結果と新ログを個別に再現。転用時に受付キーと順序が変わる',()=>{
  const a=replay('problem.md'),b=replay('transfer.md')
  assert.deepEqual([a,b],read(join(base,'examples/reservation/oracle.json')))
  assert.deepEqual(a.events.map(r=>r.expected),[-5,-2,-1,0,2,0,0,0,0])
  assert.deepEqual(b.events.map(r=>r.expected),[0,0,-4,-3,3,0,-2])
  assert.deepEqual(b.events.map(r=>r.seq),[11,12,13,14,15,16,17])
  assert.deepEqual(b.events.map(r=>r.status),['不成立','保留','成立','成立','成立','再掲・不成立','成立'])
  for(const [r,changed] of [[a,[4,7]],[b,[12,17]]]){
    assert.deepEqual(r.logged,r.available)
    assert.deepEqual(r.differentMovements,changed)
    assert.equal(r.actualResponses,null)
    assert.equal(r.releaseApproved,false)
  }
})
test('A09 作成手順の改訂は別の場所に再生成し、導入計画は原本のまま',t=>{
  const spec=read(join(base,'examples/factory-improvement-2.json'))
  const revision=revise(spec,tmp(t))
  assert.ok(revision.inspection.staticChecksPassed)
  const expected=join(work,spec.name+'.revision')
  for(const f of fs.readdirSync(expected,{recursive:true})){
    if(!fs.statSync(join(expected,f)).isFile())continue
    assert.deepEqual(fs.readFileSync(join(revision.folder,'..',f)),fs.readFileSync(join(expected,f)))
  }
  assert.ok(revision.sha256!==spec.baseHash)
  for(const product of ['codex','claude','copilot']){
    const {changes}=deploy('install',tmp(t),[product])
    assert.equal(changes.find(c=>c.path.endsWith('/'+spec.name+'/SKILL.md')).to,spec.baseHash)
    assert.ok(!changes.some(c=>/ai-se-(reservation-audit|return-check)/.test(c.path)))
  }
})
function regenerate(t,dir){
  const spec=read(join(dir,'spec.json')),target=tmp(t)
  const out=createCandidate(spec,target)
  assert.ok(out.inspection.staticChecksPassed)
  assert.equal(out.inspection.publicationApproved,false)
  for(const f of [spec.name+'/SKILL.md',spec.name+'.development.json'])
    assert.deepEqual(fs.readFileSync(join(dir,f)),fs.readFileSync(join(target,f)))
  return out
}
test('A09 同じ入力で作成された9候補の本文・開発ケースを全件照合',t=>{
  const hashes=new Set()
  for(const condition of 'abc')for(const trial of [1,2,3])
    hashes.add(regenerate(t,join(work,condition+trial)).sha256)
  assert.equal(hashes.size,9)
})
test('A09 返品照合の仮定による分岐を区別し、未確認行と再掲を二重計上しない',async()=>{
  const {evaluate}=await import('../examples/returns/check.mjs')
  const results=['reserve','accept-first','reject-first'].map(evaluate)
  assert.deepEqual(results,read(join(base,'examples/returns/oracle.json')))
  assert.deepEqual(results.map(r=>[r.count,r.amount]),[[5,1340],[7,2740],[9,4140]])
  for(const {items,confirmed} of results){
    assert.deepEqual(items.map(it=>it.age),[7,7,6,7,7,7,7,8])
    assert.deepEqual(items.slice(0,5).map(it=>it.accepted),[3,0,2,0,0])
    assert.equal(items[4].status,'競合保留')
    assert.equal(items[7].status,'期限外')
    assert.equal(items[5].accepted*items[6].accepted,0)
    assert.equal(confirmed,false)
  }
})
test('A09 追加指針と生成3本を再現し、匿名評価の条件・前後の版を照合',async t=>{
  const spec=read(join(base,'examples/factory-improvement-3.json'))
  const revised=revise(spec,tmp(t))
  assert.equal(revised.inspection.staticChecksPassed,true)
  for(const f of ['SKILL.md',...Object.keys(revised.resources)])
    assert.deepEqual(fs.readFileSync(join(revised.folder,f)),fs.readFileSync(join(work,'recheck',spec.name+'.revision',spec.name,f)))
  const {report}=await import('../tools/factory-report.mjs')
  const {results}=report()
  assert.equal(results.length,4)
  assert.equal(results.at(-1).factoryBundle,revised.inspection.bundleHash)
  for(const {trials} of results)for(const trial of trials){
    if(trial.key.startsWith('d'))assert.equal(regenerate(t,join(work,trial.key)).sha256,trial.skillHash)
  }
  assert.deepEqual(report(),read(join(work,'results.json')))
})
test('A09 返品の3候補は同じ生成入力で再現でき、独立採点は原回答の版と一致',async t=>{
  for(const attempt of [1,2,3])regenerate(t,join(base,'evidence/returns/r'+attempt))
  const {study}=await import('../tools/field-study.mjs')
  const result=study()
  assert.equal(result.publicationApproved,false)
  for(const output of Object.values(result.outputs)){
    assert.equal(output.duplicateContent,false)
    for(const row of output.conditions)assert.equal(row.max,24)
  }
})
test('A09 後段の再採点では対照群と改善群の原回答を変えない',()=>{
  for(const name of ['primary','transfer']){
    for(const trial of [1,2,3])for(const [before,after] of [['none','none'],['candidate','previous']]){
      const answer=(dir,tag)=>fs.readFileSync(join(work,dir,tag+trial+'.md'))
      assert.deepEqual(answer(name,before),answer(name+'2',after))
    }
  }
})
test('A04 開発試験で検出した説明と対象版が収録した審査候補に対応する',()=>{
  const proof=read(join(work,'discovery.json'))
  const roots=[join(base,'skills'),join(base,'evidence/factory/ai-se-skill-factory.revision'),
    join(work,'ai-se-skill-factory.revision'),join(work,'recheck/ai-se-skill-factory.revision')]
  assert.equal(proof.results.length,4)
  const catalog=fs.readFileSync(join(base,'examples/reservation/catalog.txt'),'utf8').trim().split('\n\n')
  assert.equal(catalog.length,15)
  for(const [i,result] of proof.results.entries()){
    const dirs=[join(roots[i],'ai-se-skill-factory')]
    if(i>=2)dirs.push(join(work,i===2?'c1':'d1','ai-se-reservation-audit'))
    if(i===3)dirs.push(join(base,'evidence/returns/r1/ai-se-return-check'))
    assert.deepEqual(result.checks,dirs.map(dir=>{
      const {name,bundleHash}=inspectSkill(dir)
      return {name,bundleHash}
    }))
    const descriptions={}
    for(const item of catalog){
      const name=item.split('\n')[0].slice(6)
      const source=fs.readFileSync(join(base,'skills',name,'SKILL.md'),'utf8')
      assert.ok(source.includes(item))
      descriptions[name]=item.split('\n')[1].slice(13)
    }
    for(const dir of dirs){
      const [name,desc]=fs.readFileSync(join(dir,'SKILL.md'),'utf8').split('\n').slice(1,3)
      const value=desc.slice(13)
      descriptions[name.slice(6)]=value.startsWith('"')?JSON.parse(value):value
    }
    const sorted=Object.fromEntries(Object.keys(descriptions).sort().map(k=>[k,descriptions[k]]))
    assert.equal(digest(JSON.stringify(sorted)),result.expectedHash)
    assert.equal(result.trials.length,3)
    for(const r of result.trials){
      assert.equal(r.descriptions,Object.keys(descriptions).length)
      assert.equal(r.errors,0)
      assert.ok(r.hooks.length===2&&r.hooks.every(h=>h.trustStatus==='untrusted'))
    }
  }
})
test('A09 説明文の選択課題は同じ17候補・12問を使用し、回答者に正解を含めない',async()=>{
  const {selection}=await import('../tools/selection.mjs')
  const dir=join(work,'selection')
  const result=selection()
  assert.deepEqual(result,read(join(dir,'report.json')))
  assert.equal(result.publicationApproved,false)
  assert.deepEqual([result.positive,result.negative],[18,18])
  const entries=fs.readFileSync(join(dir,'catalog.txt'),'utf8').trim().split('\n\n')
  const desc=Object.fromEntries(entries.map(item=>{
    const [name,line]=item.split('\n')
    const value=line.slice(13)
    return [name.slice(6),value.startsWith('"')?JSON.parse(value):value]
  }))
  assert.equal(digest(JSON.stringify(desc)),read(join(work,'discovery.json')).results.at(-1).expectedHash)
  const expected=read(join(dir,'expected.json')).map(({id,prompt})=>({id,prompt}))
  const orders=new Set()
  for(const trial of [1,2,3]){
    const questions=read(join(dir,'q'+trial+'.json'))
    orders.add(questions.map(x=>x.id).join(','))
    const byId=(a,b)=>a.id.localeCompare(b.id)
    assert.deepEqual(questions.sort(byId),expected.slice().sort(byId))
  }
  assert.equal(orders.size,3)
})
test('A09 調達の設計判断に使った原例の期待値。先頭ゼロを残し、不正な末尾空白を削らない',()=>{
  const request=fs.readFileSync(join(work,'boundary/request.md'),'utf8')
  const line=request.split('\n').find(x=>x.startsWith('2. '))
  const examples=[...line.matchAll(/「([^」]*)」/g)].map(m=>m[1])
  assert.deepEqual(examples.map(s=>/^[0-9]{9}$/.test(s)),[true,false,false,false])
})
test('A09 審査後の資料照合記録を保存済みの対応表から再構成',()=>{
  const {results}=read(join(work,'receipts.json'))
  assert.deepEqual(results.map(x=>x.task),['primary','transfer','primary2','transfer2','returns'])
  for(const {task,reviewHash,copiesMatch,publicationApproved} of results){
    const dir=task==='returns'?join(base,'evidence/returns'):join(work,task)
    const {promptHash,rubricHash,entries}=read(join(dir,'key.json'))
    const items=[['problem.md',promptHash],['rubric.md',rubricHash],...entries.map(e=>[e.code+'.md',e.sha256])]
    assert.equal(digest(JSON.stringify(items,null,2)+'\n'),reviewHash)
    assert.ok(copiesMatch&&!publicationApproved)
  }
})

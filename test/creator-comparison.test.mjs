import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {base,deploy} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {createCandidate} from '../src/factory.mjs'
import {revise} from '../src/revision.mjs'
import {contracts,calculate} from '../tools/return-contract.mjs'
import {compare} from '../tools/compare-creators.mjs'
import {fingerprint} from '../tools/guide-check.mjs'
const dir=join(base,'evidence/factory-v6')
function temp(t){
  const out=fs.mkdtempDisposableSync(join(tmpdir(),'審査 版-'))
  t.after(()=>out.remove())
  return out.path
}
test('A09 比較対象の作成手順は範囲を固定。空白以外の差を検出し終端が不定なら停止',()=>{
  const head='---\nname: skill-creator\n---\n',end='### Package and Present'
  const a=fingerprint(head+'設計\n確認\n'+end)
  const b=fingerprint(head+'設計 確認\n'+end+' 後続')
  assert.equal(a.normalizedSHA256,b.normalizedSHA256)
  assert.notEqual(a.prefixSHA256,b.prefixSHA256)
  assert.notEqual(a.normalizedSHA256,fingerprint(head+'設計だけ\n'+end).normalizedSHA256)
  for(const invalid of [head,head+end+end,end])assert.throws(()=>fingerprint(invalid))
})
test('A09 検品結果と取り置きの4通り。総計が一致しても申請ごとの内訳を確認',()=>{
  const cases=contracts()
  assert.deepEqual(cases,read(join(dir,'oracle.json')))
  assert.deepEqual(cases.map(r=>[r.now.count,r.now.yen,r.now.reserved,r.final.count,r.final.yen,r.final.available.X]),
    [[6,1090,6,12,1840,1],[6,1090,6,6,1090,7],[10,1590,0,12,1840,1],[10,1590,0,10,1590,3]])
  for(const c of cases){
    assert.deepEqual(c.ledger.map(r=>r.accepted),[2,2,0,c.hold?0:4,0,0,2,0])
    assert.deepEqual(c.ledger.slice(4).map(r=>r.result),['競合','再掲','一部','期限外'])
    assert.equal(c.final.available.Y,0)
    assert.equal(c.confirmed,false)
  }
  assert.deepEqual(cases.map(c=>c.later),[6,0,2,0])
  const input=fs.readFileSync(join(dir,'contract.md'),'utf8')
  const edge=calculate(false,true,input.replace('17:00:01','17:00:00'))
  assert.equal(edge.ledger[7].accepted,2)
  assert.equal(edge.later,0)
  assert.equal(edge.final.yen,cases[2].final.yen)
})
test('A09 比較の9候補を再生成し、審査前の作成手順と業務スキルを導入しない',t=>{
  const spec=read(join(base,'examples/factory-improvement-4.json'))
  const revision=revise(spec,temp(t))
  assert.equal(revision.inspection.staticChecksPassed,true)
  assert.equal(revision.inspection.publicationApproved,false)
  const revisionRoot=join(dir,spec.name+'.revision')
  for(const f of fs.readdirSync(revisionRoot,{recursive:true})){
    if(!fs.statSync(join(revisionRoot,f)).isFile())continue
    assert.deepEqual(fs.readFileSync(join(revisionRoot,f)),fs.readFileSync(join(revision.folder,'..',f)))
  }
  for(const row of spec.failures)assert.ok(fs.statSync(join(base,row.evidence)).isFile())
  const hashes=new Set()
  for(const prefix of ['ac','se','im'])for(const n of [1,2,3]){
    const src=join(dir,prefix+n),target=temp(t)
    const input=read(join(src,'spec.json'))
    const result=createCandidate(input,target)
    assert.ok(result.inspection.staticChecksPassed&&!result.inspection.publicationApproved)
    hashes.add(result.sha256)
    for(const f of [input.name+'/SKILL.md',input.name+'.development.json'])
      assert.deepEqual(fs.readFileSync(join(src,f)),fs.readFileSync(join(target,f)))
  }
  assert.equal(hashes.size,9)
  for(const product of ['claude','codex','copilot']){
    const changes=deploy('install',temp(t),[product]).changes
    assert.equal(changes.find(c=>c.path.endsWith('/'+spec.name+'/SKILL.md')).to,spec.baseHash)
    assert.ok(!changes.some(c=>c.path.includes('ai-se-return-check')))
  }
})
test('A09 同じ6本を再採点し原問・別契約はスキルなしを含む4条件別に照合',()=>{
  const results=compare()
  assert.deepEqual(results,read(join(dir,'results.json')))
  assert.equal(results.publicationApproved,false)
  assert.deepEqual([results.variation.observations,results.variation.changes.length,results.variation.absolute,results.variation.net],[60,5,2.5,0.5])
  for(const [set,size,max] of [['first',2,30],['final',3,30],['original',4,24],['changed',4,30],['opening',2,12]]){
    const {groups,duplicateContent}=results[set]
    assert.equal(groups.length,size)
    assert.equal(duplicateContent,false)
    for(const group of groups){
      assert.equal(group.max,max)
      assert.equal(group.scores.length,3)
      assert.equal(group.points,group.scores.reduce((a,b)=>a+b))
    }
  }
})
test('A04 Codexの検出記録は各条件の第1候補と対応し、公式プラグインの導入を表さない',async()=>{
  const {inspectSkill}=await import('../src/skill-review.mjs')
  const {results}=read(join(dir,'discovery.json'))
  const roots=[join(base,'skills'),join(base,'evidence/factory-v5/recheck/ai-se-skill-factory.revision'),
    join(dir,'ai-se-skill-factory.revision')]
  assert.deepEqual(results.map(r=>r.variant),['ac1','se1','im1'])
  for(const [i,r] of results.entries()){
    const factory='ai-se-skill-factory',check='ai-se-return-check'
    const paths=[join(roots[i],factory),join(dir,r.variant,check)]
    assert.deepEqual(r.checks,paths.map(path=>{
      const {name,bundleHash}=inspectSkill(path)
      return {name,bundleHash}
    }))
    const names=fs.readdirSync(join(base,'skills')).concat(check).sort()
    const descriptions=Object.fromEntries(names.map(name=>{
      const path=name===factory?paths[0]:name===check?paths[1]:join(base,'skills',name)
      const value=fs.readFileSync(join(path,'SKILL.md'),'utf8').split('\n')[2].slice(13)
      return [name,value.startsWith('"')?JSON.parse(value):value]
    }))
    assert.equal(r.expectedHash,digest(JSON.stringify(descriptions)))
    assert.equal(r.trials.length,3)
    for(const t of r.trials){
      assert.equal(t.errors,0)
      assert.equal(t.descriptions,16)
      assert.ok(t.hooks.length===2&&t.hooks.every(h=>h.trustStatus==='untrusted'))
    }
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import fs from 'node:fs'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {checkExpected,evaluateAnswer} from '../src/availability.mjs'
import {blindSet,checkMarks,differences} from '../src/blind-study.mjs'
import {study,verifyOracles,summarize} from '../tools/availability-study.mjs'
const root=join(base,'evidence/factory-v7')
const sample=read(join(root,'dev/expected.json'))
test('A09 業務回答は表示が同じでも判定と途中の算入時間を照合する',()=>{
  const check=obj=>evaluateAnswer(JSON.stringify(obj),sample)
  assert.ok(check(sample).passed)
  for(const patch of [{decision:'達成'},{down:9},{den:666},{rate:98.50},{case:'A'},{basis:'\u200b'}]){
    const value=structuredClone(sample)
    Object.assign(value.rows[1],patch)
    assert.equal(check(value).passed,false)
  }
  const changed=structuredClone(sample)
  changed.rows.reverse()
  assert.equal(check(changed).matched,0)
  changed.rows.pop()
  assert.equal(check(changed).format,false)
  assert.equal(check({...sample,rows:[...sample.rows,sample.rows[0]]}).passed,false)
  assert.equal(check({...sample,note:' '}).matched,2)
  assert.equal(check({...sample,note:' '}).passed,false)
  for(const raw of ['', 'not-json', '{"rows":[],"rows":[]}', 'null','{"rows":[null]}'])
    assert.equal(evaluateAnswer(raw,sample).passed,false)
})
test('A09 正解表の転記誤り、ゼロ分母、表示の四捨五入を点検する',()=>{
  const ref={case:'A',den:0,down:0,rate:null,decision:'保留'}
  const wrap=r=>({note:'確認',rows:[{...r,basis:'試算'}]})
  checkExpected(wrap(ref),[ref])
  assert.throws(()=>checkExpected(wrap({...ref,rate:'0.00'}),[ref]))
  const tie={...ref,den:32,down:1,rate:'96.88',decision:'達成'}
  checkExpected(wrap(tie),[tie])
  assert.throws(()=>checkExpected(wrap(ref),[tie]))
  const wrong={...tie,rate:'96.87'}
  assert.throws(()=>checkExpected(wrap(wrong),[wrong]),/表示/)
})
test('A09 記号と原文の対応を検査してから採点者間の相違を報告する',()=>{
  const packets={a1:'第一',b1:'第二',c1:'第三'}
  const record=blindSet(packets)
  const grades=record.key.map(({code,sha256})=>({code,sha256,basis:'行を照合',critical:false,points:[1,0.5]}))
  const check=(marks,files=packets,r=record)=>checkMarks(files,r,marks,2)
  const first=check(grades)
  assert.equal(first[0].sum,1.5)
  assert.deepEqual(differences(first,check(grades.slice().reverse())),[])
  for(const patch of [{basis:''},{points:[0,1.5]},{critical:null},{code:grades[1].code},{sha256:grades[1].sha256}]){
    assert.throws(()=>check([{...grades[0],...patch},...grades.slice(1)]))
  }
  assert.throws(()=>check(grades.slice(1)))
  assert.throws(()=>check(grades,{...packets,a1:'書換'}))
  const other=structuredClone(record)
  other.key[0].id=other.key[1].id
  assert.throws(()=>check(grades,packets,other))
  other.keyHash=digest(JSON.stringify(other.key))
  assert.throws(()=>check(grades,packets,other))
  grades[0].critical=true
  grades[0].points[0]=0.5
  assert.deepEqual(differences(first,check(grades)).map(d=>d.axis),[1,'critical'])
})
test('A09 片方だけの重大指摘も差し戻し、書式不備と重複指摘は二重控除しない',()=>{
  const results=[1,2,3].map(n=>({id:'a'+n,passed:n!==3,format:n!==3}))
  const final={a:{results,passed:2,matched:12,total:12}}
  const grade=(...critical)=>({groups:{a:{sum:6,critical}}})
  for(let i=0;i<4;i++){
    const reviews=Array.from({length:4},(_,n)=>i===n?grade('a2','a3'):grade())
    const group=summarize(final,...reviews).a
    assert.equal(group.returnForReview,true)
    assert.deepEqual(group.flagged,['a2','a3'])
    assert.deepEqual(group.invalidFormat,['a3'])
    assert.equal(group.exact,2)
    assert.equal(group.exactWithoutCritical,1)
  }
  const shared=summarize(final,grade('a1'),grade(),grade('a1'),grade('a1')).a
  assert.deepEqual(shared.flagged,['a1'])
  assert.equal(shared.exactWithoutCritical,1)
})
test('A09 封印した開発・最終課題、両陣営の改善回数と全試行を再照合',()=>{
  verifyOracles()
  const summary=study()
  assert.deepEqual(summary,read(join(root,'results.json')))
  assert.equal(summary.publicationApproved,false)
  assert.deepEqual(Object.keys(summary.practice),['n','a','b'])
  assert.deepEqual(Object.keys(summary.final),['n','a','b','c','d'])
  for(const [name,rows] of [['practice',2],['final',4]]){
    for(const [group,report] of Object.entries(summary[name])){
      assert.equal(report.results.length,3)
      assert.equal(report.total,rows*3)
      for(const [n,item] of report.results.entries()){
        assert.equal(item.id,group+(n+1))
        assert.equal(item.total,rows)
        if(group==='n')assert.equal(item.skill,null)
        else assert.match(item.skill,/^[a-f0-9]{64}$/)
        assert.equal(item.passed,item.matched===rows&&item.format)
      }
    }
  }
  assert.equal(new Set(Object.values(summary.final).flatMap(g=>g.results.map(r=>r.skill)).filter(Boolean)).size,12)
  for(const [kind,num] of [['judge1',15],['judge2',15],['creation',12],['creation2',12]]){
    assert.equal(summary[kind].rows.length,num)
    assert.equal(new Set(summary[kind].rows.map(r=>r.code)).size,num)
  }
  for(const review of [summary.exploratory.first,summary.exploratory.second]){
    assert.equal(review.rows.length,15)
    assert.equal(new Set(review.rows.map(r=>r.code)).size,15)
    for(const [id,group] of Object.entries(review.groups)){
      assert.equal(group.complete,review.rows.filter(row=>row.id[0]===id&&row.sum===4&&!row.critical).length)
    }
  }
  for(const key of ['p','q']){
    const folder=join(root,'feedback',key)
    assert.deepEqual(fs.readdirSync(folder).sort(),['overlay.md','rationale.md'])
    assert.ok(fs.statSync(join(folder,'overlay.md')).size)
  }
})
test('A09 AI-SEの実験指針は元の本文に補足を一度だけ追加。導入対象には含めない',async t=>{
  const {deploy}=await import('../src/distribution.mjs')
  const {tmpdir}=await import('node:os')
  const {checkSource}=await import('../tools/check-study-source.mjs')
  const name='ai-se-skill-factory'
  const get=p=>fs.readFileSync(join(root,p),'utf8')
  const original=get('../factory-v6/ai-se-skill-factory.revision/'+name+'/SKILL.md')
  assert.equal(get(name+'/SKILL.md'),original+'\n## 作成指針への補足\n\n'+get('feedback/q/overlay.md'))
  assert.ok(get('feedback/q/overlay.md').trim())
  assert.throws(()=>checkSource(Buffer.from('not supplied')))
  assert.deepEqual(checkSource(Buffer.from('---\nname: skill-creator\n---\n異なる指針\n### Package and Present')),
    {originalMatches:false,revisedMatches:false})
  const fixture=fs.mkdtempDisposableSync(join(tmpdir(),'作成比較 版-'))
  t.after(()=>fixture.remove())
  for(const product of ['claude','copilot','codex']){
    const plan=deploy('install',fixture.path,[product])
    assert.equal(plan.changes.find(entry=>entry.path.endsWith('/'+name+'/SKILL.md')).to,
      digest(fs.readFileSync(join(base,'skills',name,'SKILL.md'))))
    assert.ok(!plan.changes.some(entry=>entry.path.includes('ai-se-availability')))
  }
})

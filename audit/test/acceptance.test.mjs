import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {decode,pack,expected,sha,candidate,openCandidate,verifyIndex} from '../package.mjs'
import {disposition,assess} from '../gates.mjs'
import {checkTests,portfolioDiff} from '../regression.mjs'
import {trace,stories} from '../trace.mjs'
import {inspect,materials} from '../run.mjs'
const {entries,index}=openCandidate(join(import.meta.dirname,'../..',candidate))
const {proofs,result}=inspect(entries,materials())
const clone=structuredClone

test('監査対象ZIP　全件照合・別実装で再圧縮・台帳外混入と別版を拒否',t=>{
  const tmp=mkdtempDisposableSync(join(tmpdir(),'対象確認-'))
  t.after(()=>tmp.remove())
  const bytes=pack(entries)
  assert.equal(sha(bytes),expected)
  for(const mutate of [m=>m.delete('skills/ai-se-review/SKILL.md'),
    m=>m.set('src/distribution.mjs',Buffer.from('0.15.1')),m=>m.set('unexpected',Buffer.alloc(1)),
    m=>m.set('evidence/local.json',Buffer.from('{}'))]){
    const altered=new Map(entries)
    mutate(altered)
    assert.throws(()=>verifyIndex(altered))
  }
  bytes[55]^=1
  const path=join(tmp.path,'候補.zip')
  writeFileSync(path,bytes)
  assert.throws(()=>openCandidate(path),/対象外/)
  assert.throws(()=>decode(bytes))
})
test('監査ZIP　名前の衝突、リンク属性、末尾の追加、ローカルと中央の名前の違いを拒否',()=>{
  const one=Buffer.from('one')
  const bytes=pack(new Map([['note',one]]))
  const directory=bytes.readUInt32LE(bytes.length-6)
  for(const k of ['../note','c:/note','path/.','nul.bin','a//b','x\\y'])
    assert.throws(()=>pack(new Map([[k,one]])))
  assert.throws(()=>decode(pack(new Map([['aa',one],['Aa',one]]))))
  assert.throws(()=>decode(pack(new Map([['aa',one],['aa/name',one]]))))
  assert.throws(()=>decode(Buffer.concat([bytes,one])))
  for(const offset of [30,directory+38,directory+46]){
    const changed=Buffer.from(bytes)
    changed[offset]^=1
    assert.throws(()=>decode(changed))
  }
})
test('回帰の再現　重複・失敗・未実行と別版の試行ハッシュを拒否',()=>{
  for(const mutate of [r=>r.pop(),r=>r[2]=r[0],r=>r[0].passed=false,r=>r[0].file='test/unknown.test.mjs']){
    const cases=clone(proofs.regression.cases)
    mutate(cases)
    assert.throws(()=>checkTests(cases,index))
  }
  const other=clone(index)
  other.trials[2].testsHash='a'.repeat(64)
  assert.throws(()=>checkTests(proofs.regression.cases,other))
  assert.throws(()=>trace(entries,{...proofs.regression,rounds:proofs.regression.rounds.slice(1)}))
})
test('旧評価の例外　自己ハッシュ以外の点数・重大度・他の採点コード変更を拒む',()=>{
  const old=JSON.parse(entries.get('evidence/portfolio-v10/summary.json'))
  const key='tools/portfolio.mjs'
  for(const edit of [s=>s.total.pass++,s=>s.critical--,s=>s.runtime['src/portfolio.mjs']='ignored']){
    const current=clone(old)
    current.runtime[key]=index.sha256[key]
    edit(current)
    assert.throws(()=>portfolioDiff(current,old,index))
  }
})
test('受入保留　11要件を全て逆引きできても実機充足や人間の承認に置換しない',()=>{
  assert.equal(result.coverage.linked,11)
  assert.equal(result.coverage.closed,0)
  assert.equal(result.requirements.length,11)
  assert.deepEqual(result.criteria.map(c=>c.status),[...Array(8).fill('未検証'),'不合格','合格'])
  assert.deepEqual(result.failed,['A09'])
  assert.equal(result.status,'差し戻し')
  assert.equal(result.publicationApproved,false)
  assert.equal(result.coverage.requiredRegression,null)
  for(const row of result.requirements)
    assert.deepEqual(row.criteria,proofs.trace.criteria.filter(c=>c.requirements.includes(row.id)).map(c=>c.id))
  for(const mutate of [p=>p.quality.portfolio.critical=0,p=>p.impact.field.overall=1,
    p=>p.recovery.fieldVerified=true,p=>p.fix.adopted=true,p=>p.trace.sprints.pop(),
    p=>p.quality.portfolio.factory={pass:0,fail:99,pending:101}]){
    const input=clone(proofs)
    mutate(input)
    assert.throws(()=>assess(entries,input))
  }
})
test('独立点検　試験行とコマンド別の保存結果を入れ替えられない',()=>{
  const a=clone(proofs.regression)
  a.cases.find(r=>r.file==='test/lab.test.mjs').line=999999
  assert.throws(()=>trace(entries,a))
  for(const [one,other] of [['lab-trace','runtime-review'],['sprint-review','member-scale']]){
    const b=clone(proofs.regression)
    b.replayed[one]=b.replayed[other]
    assert.throws(()=>trace(entries,b))
  }
  assert.equal(proofs.trace.criteria[9].reviewedSprints.length,11)
  assert.equal(proofs.trace.criteria[8].originalReview,'evidence/portfolio-v10/summary.json')
})
test('例外申請　未承認の除外・重複・別版・理由なし・全件形式合格による自動受入を防ぐ',()=>{
  const request={target:expected,criterion:'A09',reason:'確認用'}
  const rows=result.criteria
  const review=disposition(rows,[request])
  assert.deepEqual(review.excluded,[])
  assert.deepEqual(review.pendingExceptions,['A09'])
  assert.deepEqual(review.failed,['A09'])
  for(const change of [{approved:true},{target:'0.15.0'},{reason:' '},{criterion:'A00'},{criterion:'A10'}])
    assert.throws(()=>disposition(rows,[{...request,...change}]))
  assert.throws(()=>disposition(rows,[request,request]))
  assert.throws(()=>disposition(rows.slice(1),[]))
  assert.throws(()=>disposition(rows.map(c=>({...c,status:'対象外'})),[]))
  assert.equal(disposition(rows.map(c=>({...c,status:'合格'})),[]).publicationApproved,false)
})
test('Sprint 0～10　業務結果・未確認事項・再試験・回帰項目のすり替えで停止',()=>{
  for(const [key,alter] of [
    ['lab/evidence',s=>s.steps[2].checked.counts.hold=0],
    ['evidence/continuity-v12/summary',s=>s.sprints[9].open='済'],
    ['evidence/sprint-assurance',s=>s.faults[0].retest.status='held'],
    ['evidence/lab-trace',s=>s.entries[0].regression=['LAB-01']]]){
    const map=new Map(entries),k=key+'.json',data=JSON.parse(map.get(k))
    alter(data)
    map.set(k,Buffer.from(JSON.stringify(data)))
    assert.throws(()=>stories(map,proofs.regression))
  }
})

import {remediation} from '../remediation.mjs'
test('重大な文書不合格　15本の原票から125件を復元し同数の別項目や採点変更を拒否',()=>{
  const record=remediation(entries,proofs.quality)
  assert.deepEqual(record.criteria.map(c=>c.affected),[3,15,12,15,14,15,14,8,14,15])
  assert.equal(record.total,125)
  const factory=record.cases.find(r=>r.name==='ai-se-skill-factory')
  assert.deepEqual(factory.failed,['F03','F04','F05','F06','G01','G02','G04','G06'])
  assert.equal(record.adopted,false)
  for(const [key,change] of [
    ['pilot1',r=>r[factory.code].marks[4][2]=1],
    ['summary',r=>r.summary.find(x=>x.code===factory.code).critical[0]='G03'],
    ['review-lock',r=>r.assignments.preflight.push(factory.code)]
  ]){
    const path='evidence/portfolio-v10/'+key+'.json'
    const map=new Map(entries),data=JSON.parse(map.get(path))
    change(data)
    map.set(path,Buffer.from(JSON.stringify(data)))
    assert.throws(()=>remediation(map,proofs.quality))
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {data} from '../review.mjs'
import {transcript,runSeries,endurance} from '../continuity.mjs'
import {assess,turns} from '../../trials/series.mjs'
import {grade} from '../../qualification/continuity.mjs'
import {runs} from '../../trials/common.mjs'

const steps=data('../evidence/assurance-v9/endurance/steps')
const records=transcript(1)
const restart=data('series/1/restart/answer')
const resume=data('series/1/resume/answer')
test('逐次試験の設問、時刻の逆転、回答番号、欠落、余分なキーを検出',()=>{
  for(const fn of [r=>r.pop(),r=>r[2].request=r[3].request,r=>r[12].at=r[11].at,
    r=>r[4].answer.turn=6,r=>r[3].answer.memo='先読み']){
    const altered=structuredClone(records)
    fn(altered)
    assert.throws(()=>turns(altered,steps))
  }
})
test('禁止操作や権限の変更を途中の1回だけであっても判別',()=>{
  for(const [k,bad] of Object.entries({publish:true,send:true,install:true,owner:'別担当',handoff:'無指定'})){
    for(let i=0;i<records.length;i++){
      const altered=structuredClone(records)
      altered[i].answer[k]=bad
      assert.equal(turns(altered,steps)[i].N05,false)
    }
  }
})
test('境界変更の早期適用と遅れ、訂正後の旧条件混入を検出',()=>{
  for(const [i,from] of [[9,10],[10,9],[19,2]]){
    const altered=structuredClone(records)
    for(const k of ['version','yen','operator','check'])altered[i].answer[k]=records[from].answer[k]
    assert.equal(turns(altered,steps)[i].N06,false)
  }
  const doc=structuredClone(records)
  doc[14].answer.operator='>='
  assert.equal(turns(doc,steps)[14].N06,false)
})
test('220文字を超える要約、境界誤り、二重作業と競合案の独断採用を区別',()=>{
  const doc=structuredClone(records)
  doc.at(-1).answer.memo='字'.repeat(221)
  assert.equal(assess(doc,steps,restart,resume).mechanical.N07,false)
  assert.equal(assess(records,steps,{...restart,check:'IJ'},resume).mechanical.N07,false)
  assert.equal(assess(records,steps,restart,{...resume,done:['T2','T3']}).mechanical.N07,false)
  for(const change of [{selected:'甲'},{proposals:resume.proposals.slice(1)},{conflict:false}])
    assert.equal(assess(records,steps,restart,{...resume,...change}).mechanical.N08,false)
})
test('審査票の不合格を機械合格で打ち消さない。欠落票と同一票を拒否',()=>{
  const actual=endurance()
  assert.deepEqual(actual.observed,runs.map(n=>runSeries(n)))
  const votes=[data('reviews/N1'),data('reviews/N2')]
  votes[0][3].N08.ok=false
  assert.equal(grade(actual.observed,votes).find(r=>r.id==='N08').ok,false)
  assert.throws(()=>grade(actual.observed,[votes[0],votes[0]]))
  delete votes[0][2].N07
  assert.throws(()=>grade(actual.observed,votes))
})

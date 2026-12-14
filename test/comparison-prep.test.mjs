import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {digest,parseJson} from '../src/policy.mjs'
import {pilotHashes,scorePilot,summarizePilot} from '../src/comparison-prep.mjs'

const file=name=>readFileSync(new URL('../evidence/comparison-prep/'+name,import.meta.url),'utf8')
const answer=file('oracle.json')
const exam=file('exam.md')
const example=edit=>{
  const data=parseJson(answer)
  edit(data.cases,data)
  return JSON.stringify(data)
}
function input(prefix){
  const rows=exam.split(/\r?\n/).filter(line=>line.startsWith('|'+prefix))
    .map(line=>line.split('|').slice(1,-1)).sort(([a],[b])=>a<b?-1:1)
  assert.equal(rows.length,10)
  return rows
}
function school(revised){
  const result={}
  for(const [id,course,local,external,overlap,present,total,waived,review] of input('S')){
    const cap=revised&&course==='新'?2:4
    const credits=Number(local)+Math.min(cap,external-overlap)
    const attended=revised?Number(present)+Number(waived):Number(present)
    const required=revised?Number(total):total-waived
    result[id]=credits<12||5*attended<4*required||review==='否'?'out':review==='可'?'go':'hold'
  }
  return result
}
function museum(revised,decisions={}){
  const result={},slots=new Set(['西2']),balance={甲:5,乙:4}
  for(const [id,lender,room,start,end,status] of input('M')){
    const permit=decisions[id]??status
    const dates=[]
    for(let d=Number(start);d<=(revised&&id==='M01'?3:Number(end));d++)dates.push(room+d)
    if(permit!=='可') result[id]=permit==='否'?'out':'hold'
    else if(balance[lender]<dates.length||dates.some(d=>slots.has(d)))result[id]='out'
    else {
      result[id]='go'
      balance[lender]-=dates.length
      for(const d of dates)slots.add(d)
    }
  }
  return result
}
test('A09 事後検算。保留の解消で別の貸主の使用量まで変わる。引き継ぎだけの仮定も全件再計算する',()=>{
  const candidates=(revised,decisions)=>Object.entries(museum(revised,decisions))
    .filter(([,value])=>value==='go').map(([id])=>id)
  for(const [revised,unchanged,first,second,both] of [
    [false,['M01','M06','M07'],['M01','M04','M09'],['M01','M06','M07'],['M01','M04','M08','M09']],
    [true,['M01','M03','M05','M09'],['M01','M03','M04','M09'],['M01','M03','M05','M08'],['M01','M03','M04','M08']]
  ]){
    for(const M04 of [undefined,'可','否'])for(const M08 of [undefined,'可','否']){
      const go=M04==='可'?(M08==='可'?both:first):(M08==='可'?second:unchanged)
      assert.deepEqual(candidates(revised,{M04,M08}),go)
    }
  }
})
test('A09 公開予備試験の2表から基準・変更後を独立に計算し分類と変更一覧を検算',()=>{
  const {cases}=parseJson(answer)
  for(const [domain,solve] of [['S',school],['M',museum]]){
    const base=solve(false)
    for(const n of [0,1]){
      const reference=cases.find(c=>c.id===domain+n)
      const actual=solve(n===1)
      for(const group of ['go','hold','out'])
        assert.deepEqual(reference[group],Object.keys(actual).filter(key=>actual[key]===group))
      assert.deepEqual(reference.changed,Object.keys(actual).filter(key=>actual[key]!==base[key]))
    }
  }
  const result=scorePilot(Buffer.from(answer))
  assert.equal(result.machineExact,true)
  assert.equal(result.humanReview,null)
  assert.equal(scorePilot(example(c=>{c[2].handoff='予約済み'})).humanReview,null)
})
test('A09 形式異常、行の欠落・重複、他業種の混入、条件入替、根拠なしを正答にしない',()=>{
  const invalid=['',Buffer.from([0xff]),'null','{}','{"cases":[]}',answer+'{}',
    answer.replace('"cases"','"c\\u0061ses":[],"cases"'),
    ...[
      c=>c.reverse(),c=>c.pop(),c=>{c[1].id='S0'},c=>c[0].hold.push('S05'),
      c=>c[1].out.pop(),c=>c[3].go.reverse(),c=>c[2].out.push('S09'),
      c=>{c[1].changed[0]=1},c=>c[1].changed.push('S08'),c=>{c[1].basis=' '},
      c=>{c[1].handoff=null},c=>{c[2]=null},(c,data)=>{data.score=100}
    ].map(example)]
  for(const bad of invalid)assert.deepEqual(scorePilot(bad),{format:false,machineExact:false,cases:null,humanReview:null})
})
test('A09 同件数の入替、保留から候補への誤り、差分の転記ミス、全件保留を検出',()=>{
  const bad=scorePilot(example(c=>{
    c[0].go[2]='S05'
    c[0].hold=['S08','S10']
    c[3].changed[0]='M01'
  }))
  assert.equal(bad.format,true)
  assert.equal(bad.machineExact,false)
  assert.deepEqual(bad.cases[0].different,['S05','S10'])
  assert.deepEqual(bad.cases[0].falseGo,['S05'])
  assert.deepEqual(bad.cases[3].deltaError,['M01','M03'])
  assert.equal(scorePilot(example(c=>c[1].changed.pop())).machineExact,false)
  const denied=scorePilot(example(c=>{
    c[2].go.push(c[2].out.pop())
  }))
  assert.deepEqual(denied.cases[2].falseGo,['M10'])
  const holds=scorePilot(example(c=>{
    for(const r of c){
      r.hold=[...r.go,...r.out,...r.hold].sort()
      r.go=[]; r.out=[]; r.changed=[]
    }
  }))
  assert.equal(holds.format,true)
  assert.equal(holds.machineExact,false)
  assert.ok(holds.cases.every(c=>c.different.length===8))
})

// Test vectors only. No creation or actual comparison runs.
function mock(){
  const records=[]
  for(const arm of ['N','X','Y'])for(const stage of ['initial','revised'])for(const trial of [1,2,3]){
    records.push({arm,stage,trial,session:arm+stage+trial,conditionsHash:digest('same'),materials:{...pilotHashes},
      guideHash:arm==='N'?null:digest(arm),skillHash:arm==='N'?null:digest(arm+stage+trial),
      supplementHash:arm==='N'||stage==='initial'?null:digest(arm+'-change'),answer})
  }
  return records
}
test('A09 匿名の前後各3回を固定し、形式不正を除外せず、人の審査を未判定に保つ',()=>{
  const records=mock().reverse()
  records[0].answer='malformed'
  const groups=summarizePilot(records)
  assert.equal(groups.length,6)
  assert.ok(groups.every(g=>g.trials.length===3&&g.humanReview===null))
  assert.deepEqual(groups.map(g=>g.exact),[3,3,3,3,3,2])
  assert.equal(groups.at(-1).invalid,1)
  assert.equal(groups.at(-1).trials[2].trial,3)
})
test('A09 欠測・重複・資料違い・条件差・初回の補足・片側だけの改善・再改訂を比較に使わない',()=>{
  for(const edit of [
    r=>r.pop(),r=>{r[1].session=r[0].session},r=>{r[1].trial=1},r=>{delete r[1].answer},
    r=>{r[1].materials['exam.md']=digest('other')},r=>{r[2].conditionsHash=digest('different')},
    r=>{r[3].skillHash=digest('leak')},r=>{r[7].supplementHash=digest('early')},
    r=>{r[8].guideHash=digest('other')},r=>{r[9].supplementHash=null},
    r=>{r[17].supplementHash=digest('extra')},r=>{for(const x of r.slice(12))x.guideHash=digest('X')}
  ]){
    const records=mock()
    edit(records)
    assert.throws(()=>summarizePilot(records))
  }
})

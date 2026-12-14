import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {compareFile,pairs} from '../src/pairs.mjs'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {score} from '../src/factory.mjs'

const example=join(base,'examples/comparison.json')
function sample(){return read(example)}
function cli(...args){
  return spawnSync(process.execPath,[join(base,'ai-se.mjs'),'pairs',...args],{encoding:'utf8',timeout:30000})
}

test('対応比較　純増が正でも個別後退と片側欠測は保留。原票の並び順に依存しない',()=>{
  const input=sample()
  const result=pairs(input)
  assert.deepEqual(result,{versions:{previous:'v1',candidate:'v2'},conditions:'synthetic-1',
    planned:5,paired:4,totals:{n:4,previous:2,candidate:3,net:1},rates:{previous:0.5,candidate:0.75},
    correctBoth:['A'],wrongBoth:[],improved:['B','D'],regressed:['C'],
    unpaired:[{id:'E',missing:['candidate']}],complete:false,status:'hold',publicationApproved:false})
  assert.deepEqual(input,sample())
  input.previous.rows.reverse()
  assert.deepEqual(pairs(input),result)
})

test('対応比較　完全対なしと全問誤答を区別し、片側・両側の欠測を残す',()=>{
  const input=sample()
  input.previous.rows=input.previous.rows.slice(-1)
  input.candidate.rows.pop()
  const result=pairs(input)
  assert.equal(result.paired,0)
  assert.equal(result.totals,null)
  assert.deepEqual(result.rates,{previous:null,candidate:null})
  assert.deepEqual(result.unpaired.map(x=>x.missing),
    [['previous'],['previous'],['previous'],['previous','candidate'],['candidate']])
  const wrong=sample()
  wrong.cases.pop()
  wrong.previous.rows.pop()
  for(const row of [...wrong.previous.rows,...wrong.candidate.rows])row.correct=false
  const both=pairs(wrong)
  assert.deepEqual(both.totals,{n:4,previous:0,candidate:0,net:0})
  assert.deepEqual(both.rates,{previous:0,candidate:0})
  assert.deepEqual(both.wrongBoth,wrong.cases)
  assert.equal(both.complete,true)
  assert.equal(both.status,'hold')
})

test('対応比較　予定外・重複・条件差・証跡の流用・同一版・未知項目・型違いを拒否',()=>{
  for(const modify of [
    x=>x.cases=[],x=>x.cases.pop(),x=>x.cases.push('A'),x=>x.cases.push('b'),
    x=>x.cases.push('bad id'),x=>x.cases.push('a'.repeat(97)),x=>x.cases.push('Ａ'),
    x=>x.candidate.rows[0].id='B',x=>x.candidate.rows[0].id='a',
    x=>x.candidate.rows[0].evidence='v1-A',x=>x.candidate.rows[0].evidence='V1-a',
    x=>x.candidate.rows[0].evidence='V2-b',x=>delete x.candidate.rows[0].evidence,
    x=>x.candidate.conditions='other',x=>x.previous.version='v2',x=>x.previous.version='V2',
    x=>x.approved=true,x=>x.previous.approved=true,x=>x.previous.rows[0].approved=true,
    x=>x.previous.rows[1].correct=1,x=>x.previous.rows[0].correct=null
  ]){
    const input=sample()
    modify(input)
    assert.throws(()=>pairs(input))
  }
})

test('対応比較　4試行の旧新が欠測・誤答・正答となる6,561通りを全分類・分母・保留条件まで照合',()=>{
  const input=sample()
  input.cases.pop()
  const keys=['wrongBoth','improved','regressed','correctBoth']
  for(let mask=0;mask<6561;mask++){
    let code=mask
    const scores=[]
    for(const version of ['previous','candidate']){
      const vector=input.cases.map(()=>{const n=code%3;code=Math.floor(code/3);return n-1})
      scores.push(vector)
      input[version].rows=vector.flatMap((v,i)=>v===-1?[]:[{id:input.cases[i],correct:v===1,evidence:version+i}])
    }
    const [a,b]=scores
    const indices=[0,1,2,3].filter(i=>a[i]>=0&&b[i]>=0)
    const sum=v=>indices.reduce((count,i)=>count+v[i],0)
    const n=indices.length
    const r=pairs(input)
    for(const [j,key] of keys.entries())
      assert.deepEqual(r[key],indices.filter(i=>2*a[i]+b[i]===j).map(i=>input.cases[i]))
    assert.deepEqual(r.unpaired,input.cases.flatMap((id,i)=>indices.includes(i)?[]:[
      {id,missing:['previous','candidate'].filter((_,v)=>scores[v][i]===-1)}
    ]))
    assert.equal(r.paired,n)
    assert.deepEqual(r.totals,n?{n,previous:sum(a),candidate:sum(b),net:sum(b)-sum(a)}:null)
    assert.deepEqual(r.rates,{previous:n?sum(a)/n:null,candidate:n?sum(b)/n:null})
    assert.equal(r.status,n===4&&sum(b)===4?'compared':'hold')
    assert.equal(r.publicationApproved,false)
  }
})

test('対応比較　発動の正誤と作業成否と規約遵守を混ぜず、完全な3試行では score の新旧差と一致',()=>{
  const spec={skill:'ai-se-impact',cases:[{id:'P',prompt:'対象',expected:true},{id:'N',prompt:'対象外',expected:false}]}
  const rows=[]
  for(const variant of ['none','previous','candidate'])for(const trial of [1,2,3]){
    for(const {id,expected} of spec.cases){
      const old=variant==='previous'
      const wrongRoute=trial===(old?1:3)
      rows.push({skill:spec.skill,caseHash:digest(JSON.stringify(spec.cases)),variant,version:variant,
        environment:'os',model:'model',permissions:'local',start:'snapshot',evidence:variant+id+trial,id,trial,
        triggered:variant!=='none'&&(wrongRoute?!expected:expected),
        passed:trial===(old?2:1),violation:id===(old?'P':'N')&&trial===1})
    }
  }
  const main=score(spec,rows).comparisons.find(r=>r.variant==='previous')
  const key=r=>r.id+'-'+r.trial
  const cases=rows.filter(r=>r.variant==='previous').map(key)
  for(const [metric,correct] of Object.entries({
    quality:r=>r.passed,compliance:r=>!r.violation,routing:r=>r.triggered===(r.id==='P')
  })){
    const batch=version=>({version,conditions:'os1',rows:rows.filter(r=>r.variant===version)
      .map(r=>({id:key(r),evidence:r.evidence,correct:correct(r)}))})
    const result=pairs({cases,previous:batch('previous'),candidate:batch('candidate')})
    for(const k of ['improved','regressed']){
      const expected=main[k].filter(row=>row.metric===metric).map(key)
      assert.ok(expected.length)
      assert.deepEqual(result[k],expected)
    }
  }
})

test('対応比較　CLIの終了値、指紋、入力不変、重複キーと不正値を出力に含めないことを確認',()=>{
  const result=cli(example)
  assert.equal(result.status,2,result.stderr)
  assert.deepEqual(JSON.parse(result.stdout),{sha256:digest(readFileSync(example)),...pairs(sample())})
  using area=mkdtempDisposableSync(join(tmpdir(),'比較 対-'))
  const file=join(area.path,'PRIVATE-TOKEN.json')
  const input=sample()
  input.candidate.rows[2].correct=true
  input.candidate.rows.push({id:'E',correct:true,evidence:'v2-E'})
  const valid=JSON.stringify(input)
  writeFileSync(file,valid)
  const ok=cli(file)
  assert.equal(ok.status,0,ok.stderr)
  assert.equal(JSON.parse(ok.stdout).publicationApproved,false)
  assert.equal(readFileSync(file,'utf8'),valid)
  assert.equal(cli(file,'--apply').status,1)
  for(const text of [
    valid.replace('"correct":true','"corr\\u0065ct":false,"correct":true'),
    '{"PRIVATE-TOKEN":',Buffer.from([0xff])
  ]){
    writeFileSync(file,text)
    assert.throws(()=>compareFile(file),/比較を停止/)
    const bad=cli(file)
    assert.equal(bad.status,1)
    assert.equal(bad.stdout,'')
    assert.doesNotMatch(bad.stderr,/PRIVATE-TOKEN/)
  }
})

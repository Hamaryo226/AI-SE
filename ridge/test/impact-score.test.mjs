import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {digest,read} from '../src/policy.mjs'
import {impactScore} from '../src/impact-score.mjs'

const base=join(import.meta.dirname,'..')
const example=join(base,'examples/impact')
const hash='4ccb85a2fbc62a12ceb5e7c53c741c63cb406828048a70a31df26d243daff4bd'
function args(root){
  return [join(root,'private/plan.json'),join(root,'reports'),join(root,'private/review-1.json'),
    join(root,'private/review-2.json'),hash]
}
function cli(input,status){
  const r=spawnSync(process.execPath,[join(base,'ai-se.mjs'),'impact-score',...input],{encoding:'utf8'})
  assert.equal(r.status,status,r.stderr)
  assert.doesNotMatch(r.stdout+r.stderr,/非公開|倉庫|試験専用|会員番号|JUDGE/)
  if(status===1)assert.equal(r.stdout,'')
  else assert.deepEqual(JSON.parse(r.stdout),impactScore(...input))
}
function fixture(t){
  const d=fs.mkdtempDisposableSync(join(tmpdir(),'非公開 影響-'))
  t.after(()=>d.remove())
  fs.cpSync(example,d.path,{recursive:true})
  return args(d.path)
}
const save=(path,value)=>fs.writeFileSync(path,JSON.stringify(value))
// Rebuild all three synthetic reports with fresh bindings after an intentional fixture change.
function generate(t,n,ids,major=true){
  const input=fixture(t)
  const [p,dir,a,b]=input,plan=read(p)
  plan.criteria=Array.from({length:n},(_,i)=>({critical:i===0&&major,expected:'試験専用'+i}))
  save(p,plan)
  input[4]=digest(fs.readFileSync(p))
  const trials=[1,2,3].map(trial=>{
    const header={trial,taskSha256:digest(plan.task),conditionsSha256:digest(plan.conditions),skillSha256:plan.skillSha256}
    const body=[JSON.stringify(header),...ids.map((_,i)=>'非公開の指摘'+trial+'-'+i),''].join('\r\n')
    fs.writeFileSync(join(dir,'trial-'+trial+'.txt'),body)
    return {trial,reportSha256:digest(body),marks:ids.map((criterion,i)=>({criterion,line:i+2,reason:'試験専用の根拠'}))}
  })
  for(const [i,file] of [a,b].entries())save(file,{planSha256:input[4],reviewer:'JUDGE'+i,trials})
  return input
}
const seq=n=>Array.from({length:n},(_,i)=>i+1)

test('A02 合成例は重大見逃し・過剰検出・審査漏れを区別し、原文を出さない',()=>{
  const input=args(example),report=impactScore(...input)
  const [a,b,c]=report.trials
  assert.equal(report.status,'hold')
  assert.equal(report.metTrials,1)
  assert.deepEqual(a.recall,{hits:3,total:3,ratio:1})
  assert.deepEqual(b.criticalMissed,[1])
  assert.deepEqual(b.extras,[4])
  assert.deepEqual(b.precision,{hits:2,total:3,ratio:2/3})
  assert.deepEqual(c.ungraded,[{line:4,missing:[2]}])
  assert.equal(c.recall,null)
  assert.equal(c.missed,null)
  cli(input,2)
})

test('A02 19/20は達成、94.99%台や重大1件欠落は未達。適合率の分母は報告全件',t=>{
  const input=generate(t,20,[...seq(19),null,null])
  const report=impactScore(...input)
  assert.equal(report.metTrials,3)
  assert.equal(report.status,'met')
  assert.equal(report.publicationApproved,false)
  assert.equal(report.humanAcceptance,'not-assessed')
  assert.equal(report.field,'not-assessed')
  assert.deepEqual(report.trials[0].precision,{hits:19,total:21,ratio:19/21})
  assert.deepEqual(report.trials[0].missed,[20])
  cli(input,0)
  const near=impactScore(...generate(t,1019,seq(968)))
  assert.equal(near.trials[0].recall.ratio.toFixed(4),'0.9500')
  assert.equal(near.metTrials,0)
  const critical=impactScore(...generate(t,20,seq(20).slice(1)))
  assert.deepEqual(critical.trials[0].criticalMissed,[1])
  assert.equal(critical.metTrials,0)
})

test('A02 重大の分母ゼロ・報告ゼロ・未提出・採点票の試行欠落は保留',t=>{
  const noMajor=impactScore(...generate(t,1,[1],false))
  assert.equal(noMajor.trials[0].critical.ratio,null)
  assert.equal(noMajor.metTrials,0)
  const empty=impactScore(...generate(t,1,[]))
  assert.equal(empty.trials[0].precision.ratio,null)
  assert.equal(empty.trials[0].recall.ratio,0)
  assert.equal(empty.metTrials,0)
  const input=generate(t,1,[1])
  fs.unlinkSync(join(input[1],'trial-2.txt'))
  const review=read(input[2])
  review.trials.pop()
  save(input[2],review)
  const r=impactScore(...input)
  assert.equal(r.metTrials,1)
  assert.equal(r.trials[1].missingReport,true)
  assert.equal(r.trials[1].precision,null)
  assert.deepEqual(r.trials[2].missingReviews,[1])
  assert.equal(r.status,'hold')
})

test('A02 審査者の不一致があれば率と見逃しを確定せず、試行を平均で埋めない',t=>{
  const input=generate(t,20,seq(20))
  const review=read(input[3])
  review.trials[2].marks[19].criterion=null
  save(input[3],review)
  const r=impactScore(...input)
  assert.equal(r.metTrials,2)
  assert.equal(r.status,'hold')
  assert.deepEqual(r.trials[2].disagreements,[21])
  for(const k of ['missed','critical','recall','precision'])assert.equal(r.trials[2][k],null)
})

test('A02 審査後に誤報を追記・報告を交換・条件や版を変更したら拒否',t=>{
  const input=fixture(t),[p,dir,a,b]=input
  const path=join(dir,'trial-1.txt'),original=fs.readFileSync(path,'utf8')
  fs.appendFileSync(path,'非公開の余分な報告\n')
  cli(input,1)
  fs.copyFileSync(join(dir,'trial-2.txt'),path)
  assert.throws(()=>impactScore(...input))
  const lines=original.split('\n')
  for(const key of ['taskSha256','conditionsSha256','skillSha256']){
    const modified=[JSON.stringify({...JSON.parse(lines[0]),[key]:'0'.repeat(64)}),...lines.slice(1)].join('\n')
    fs.writeFileSync(path,modified)
    for(const file of [a,b]){
      const review=read(file)
      review.trials[0].reportSha256=digest(modified)
      save(file,review)
    }
    assert.throws(()=>impactScore(...input))
  }
  fs.writeFileSync(path,original)
  for(const file of [a,b])fs.copyFileSync(join(example,'private',file===a?'review-1.json':'review-2.json'),file)
  fs.appendFileSync(p,' ')
  assert.throws(()=>impactScore(...input))
  input[4]=digest(fs.readFileSync(p))
  assert.throws(()=>impactScore(...input))
})

test('A02 重複・範囲外の根拠行、空の理由、同じ審査者、丸められた行番号を拒否',t=>{
  const input=fixture(t),file=input[2],original=read(file)
  for(const edit of [
    r=>r.reviewer='J2',r=>r.trials.push(r.trials[0]),r=>r.trials[0].trial=4,
    r=>r.trials[0].marks[1].criterion=1,r=>r.trials[0].marks[0].criterion=4,
    r=>r.trials[0].marks[0].reason='\u200b',r=>r.trials[0].marks[0].reason='  ',
    ...[0,1,3,5].map(line=>r=>r.trials[0].marks[0].line=line)
  ]){
    const r=structuredClone(original)
    edit(r)
    save(file,r)
    assert.throws(()=>impactScore(...input))
  }
  for(const literal of ['2.00000000000000001','2e0','2,"line":2']){
    fs.writeFileSync(file,JSON.stringify(original).replace('"line":2','"line":'+literal))
    assert.throws(()=>impactScore(...input))
  }
})

test('A02 正解表と回答の混在、別名リンク、想定外の回答ファイルを拒否',t=>{
  const input=fixture(t),[plan,dir]=input
  fs.copyFileSync(plan,join(dir,'非公開.json'))
  assert.throws(()=>impactScore(...input))
  fs.unlinkSync(join(dir,'非公開.json'))
  const overlap=join(dir,'..','plan.json')
  fs.copyFileSync(plan,overlap)
  assert.throws(()=>impactScore(overlap,...input.slice(1)))
  fs.linkSync(join(dir,'trial-1.txt'),join(dir,'..','alias.txt'))
  assert.throws(()=>impactScore(...input))
})

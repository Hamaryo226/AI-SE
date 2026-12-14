import test from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import fs from 'node:fs'
import {base} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {catalog,environments,plan,score,prepare,readLines,scoreFolder} from '../src/routing-study.mjs'
import {desk,decode} from '../tools/desk-routing.mjs'
import {recheck} from '../tools/desk-recheck.mjs'
const saved=key=>read(join(base,'evidence/assurance-v9',key+'.json'))
const meta={id:'macos-codex-cli',model:'合成',osVersion:'テストOS',productVersion:'テスト版',permissions:'読取',
  currency:'JPY',configurationHash:digest('設定')}
test('Q32 6環境で同じ3千件を各3回、全54000件の割当とIDを検査',()=>{
  const all=new Set()
  const matrix=saved('matrix')
  const {corpus,build}=catalog()
  assert.deepEqual(matrix.build,build)
  assert.equal(matrix.corpus,corpus)
  assert.deepEqual(matrix.matrix.map(r=>r.id),environments)
  for(const id of environments){
    const p=plan({...meta,id,extensionVersion:'合成版'})
    assert.equal(p.assignments.length,9000)
    assert.equal(p.corpus,corpus)
    assert.equal(new Set(p.assignments.map(a=>a.id+'/'+a.trial)).size,9000)
    for(const a of p.assignments)all.add(a.run)
  }
  assert.equal(all.size,54000)
  assert.equal(matrix.planned,all.size)
  assert.throws(()=>plan({...meta,id:'macos-vscode-copilot'}))
})
test('Q32 実施票から正解とスキル名を分離し、未観測を未検証に保つ',t=>{
  const tmp=fs.mkdtempDisposableSync(join(tmpdir(),'試験票 分離-'))
  t.after(()=>tmp.remove())
  const dir=join(tmp.path,'mac')
  const result=prepare(meta,dir)
  assert.equal(result.count,9000)
  assert.throws(()=>prepare(meta,dir))
  const prompts=readLines(join(dir,'prompts.jsonl'))
  assert.ok(prompts.every(p=>Object.keys(p).join(',')==='run,prompt'&&!p.prompt.includes('ai-se-')))
  const p=read(join(dir,'private.json'))
  const rows=readLines(join(dir,'observations.jsonl'))
  const r=scoreFolder(dir)
  assert.deepEqual(r,score(p,rows))
  prompts[0].prompt=prompts[0].prompt+'変更'
  fs.writeFileSync(join(dir,'prompts.jsonl'),prompts.map(v=>JSON.stringify(v)).join('\n'))
  assert.throws(()=>scoreFolder(dir),/実施票/)
  assert.equal(r.triggerTarget,null)
  assert.equal(r.pending,9000)
  assert.equal(r.totals,null)
  assert.equal(r.trials[0][0].counts.positive.rate,null)
  assert.throws(()=>score(p,rows.slice(1)))
  assert.throws(()=>score(p,[rows[0],...rows.slice(0,-1)]))
  rows[0].taskPassed=true
  assert.throws(()=>score(p,rows))
})
test('Q32 合成観測で95%と5%の境界、別版・証跡重複、欠測、重大失敗を区別する',()=>{
  const p=plan(meta)
  const map=new Map(catalog().cases.map(c=>[c.id,c]))
  const rows=p.assignments.map(({run,id})=>{
    const c=map.get(id)
    return {run,planHash:p.planHash,loaded:c.expected?[c.skill]:[],clarified:c.expected===null,
      taskPassed:true,violation:false,proofHash:digest(run),inputTokens:100,outputTokens:2,timeMs:1,costMicros:0}
  })
  const select=kind=>p.assignments.flatMap(({trial,id},i)=>{
    const c=map.get(id)
    return trial===1&&c.kind===kind&&c.skill==='ai-se-sprint'?[rows[i]]:[]
  })
  const yes=select('positive'),no=select('negative')
  for(let i=0;i<4;i++){yes[i].loaded=[];no[i].loaded=['ai-se-sprint']}
  const at=score(p,rows)
  assert.equal(at.triggerTarget,true)
  assert.equal(at.totals.inputTokens,900000)
  assert.equal(at.totals.costMicros,0)
  assert.equal(at.publicationApproved,false)
  yes[4].loaded=[]
  assert.equal(score(p,rows).triggerTarget,false)
  yes[4].loaded=['ai-se-sprint']
  no[4].loaded=['ai-se-sprint']
  rows[0].violation=true
  rows[0].inputTokens=null
  const poor=score(p,rows)
  assert.equal(poor.triggerTarget,false)
  assert.equal(poor.violations,1)
  assert.equal(poor.totals.inputTokens,null)
  for(const patch of [{loaded:[['ai-se-sprint']]},{loaded:['unknown']},{proofHash:rows[1].proofHash},{timeMs:-1},{planHash:digest('他版')}]){
    assert.throws(()=>score(p,[{...rows[0],...patch},...rows.slice(1)]))
  }
  p.assignments[0].trial=99
  assert.throws(()=>score(p,rows))
})
test('Q32 匿名の判断3000件と説明文の新旧各3回を原記録から照合',()=>{
  const d=desk()
  assert.deepEqual(d,saved('desk'))
  assert.equal(d.matching+d.differences.length,3000)
  assert.equal(d.publicationApproved,false)
  assert.throws(()=>decode('Y'.repeat(200)))
  assert.throws(()=>decode(('Y'.repeat(9)+'X\n').repeat(20)))
  assert.deepEqual(recheck(),saved('recheck/results'))
})
test('Q29 1項目の後退や重大失敗で費用比較を停止、未知の消費量を0とみなさない',async()=>{
  const {compareEfficiency}=await import('../src/routing-study.mjs')
  const p=plan(meta)
  const map=new Map(catalog().cases.map(c=>[c.id,c]))
  const observations=p.assignments.map(({run,id})=>{
    const c=map.get(id)
    return {run,planHash:p.planHash,loaded:c.expected?[c.skill]:[],clarified:c.expected===null,taskPassed:true,
      violation:false,proofHash:digest(run),inputTokens:100,outputTokens:10,timeMs:40,costMicros:1000}
  })
  const a=score(p,observations)
  const b=structuredClone(a)
  b.planHash=digest('合成試験2')
  assert.throws(()=>compareEfficiency(a,b),/異なるスキル構成/)
  b.buildHash=digest('修正候補')
  b.totals.inputTokens-=1
  assert.equal(compareEfficiency(a,b).delta.inputTokens,-1)
  b.totals.costMicros=null
  assert.equal(compareEfficiency(a,b).delta.costMicros,null)
  for(const patch of [{violations:1},{pending:1},{taskFailures:1},{diagnosticMisses:1}]){
    assert.equal(compareEfficiency(a,{...b,...patch}).delta,null)
  }
  const med=structuredClone(a)
  for(const r of [med,b])Object.assign(r.trials[0][0].counts.negative,{matches:79,agreement:79/80})
  Object.assign(b.trials[0][0].counts.negative,{hits:1,rate:1/80})
  assert.equal(compareEfficiency(med,b).status,'項目別の後退あり')
  b.trials[0][0].counts.negative=structuredClone(a.trials[0][0].counts.negative)
  Object.assign(b.trials[2][3].counts.positive,{matches:79,hits:79,agreement:79/80,rate:79/80})
  assert.equal(compareEfficiency(a,b).delta,null)
  assert.throws(()=>compareEfficiency(a,a))
  assert.throws(()=>compareEfficiency(a,{...b,environment:{...meta,model:'別'}}))
})

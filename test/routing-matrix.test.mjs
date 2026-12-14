import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {base,release} from '../src/distribution.mjs'
import {digest,read} from '../src/policy.mjs'
import {catalog,environments,prepare,readLines,scoreFolder} from '../src/routing-study.mjs'
import {scoreMatrix} from '../tools/routing-matrix.mjs'

const cases=new Map(catalog().cases.map(c=>[c.id,c]))
const meta=(id,currency)=>({id,model:'試験用の非出力文字列',osVersion:'合成OS',productVersion:'合成版',permissions:'読取',
  ...(id.endsWith('copilot')?{extensionVersion:'合成拡張'}:{}),currency,configurationHash:digest(id)})
const lines=rows=>rows.map(row=>JSON.stringify(row)).join('\n')+'\n'
const save=(root,id,rows)=>fs.writeFileSync(join(root,id,'observations.jsonl'),lines(rows))
const temporary=t=>{
  const dir=fs.mkdtempDisposableSync(join(tmpdir(),'発動6環境 回帰-'))
  t.after(()=>dir.remove())
  return dir.path
}
const run=(tool,path)=>spawnSync(process.execPath,[join(base,'tools',tool+'.mjs'),'score',path],
  {encoding:'utf8',maxBuffer:2**20})
function fixture(root,index,edit=()=>{},currency='JPY'){
  const id=environments[index],dir=join(root,id)
  prepare(meta(id,currency),dir)
  const p=read(join(dir,'private.json'))
  const rows=p.assignments.map(({run,id})=>{
    const c=cases.get(id)
    return {run,planHash:p.planHash,loaded:c.expected?[c.skill]:[],clarified:c.expected===null,taskPassed:true,
      violation:false,proofHash:digest(run),inputTokens:1,outputTokens:2,timeMs:3,costMicros:index?4:0}
  })
  edit(rows,p)
  save(root,id,rows)
  return rows
}
test('A04 6環境の全54,000行を原票から再採点し、1試行だけの閾値逸脱も全体平均で相殺しない',t=>{
  const root=temporary(t)
  const target=environments[0]
  let positives,negatives
  const rows=fixture(root,0,(rows,p)=>{
    const select=kind=>p.assignments.flatMap(({trial,id},i)=>{
      const c=cases.get(id)
      return trial===3&&c.skill==='ai-se-sprint'&&c.kind===kind?[rows[i]]:[]
    })
    positives=select('positive')
    negatives=select('negative')
    for(let i=0;i<4;i++){positives[i].loaded=[];negatives[i].loaded=['ai-se-sprint']}
  })
  for(let i=1;i<6;i++)fixture(root,i)
  const result=run('routing-matrix',root)
  assert.equal(result.status,0,result.stderr)
  assert.ok(!result.stdout.includes('試験用の非出力文字列'))
  const full=JSON.parse(result.stdout)
  assert.equal(full.release,release)
  assert.deepEqual(full.cells.map(c=>c.id),environments)
  assert.equal(full.cells.reduce((s,c)=>s+c.trials.flat().length,0),270)
  assert.equal(full.completed,54000)
  assert.equal(full.pending,0)
  assert.equal(full.triggerTarget,true)
  assert.equal(full.readyForReview,true)
  assert.equal(full.publicationApproved,false)
  assert.equal(full.humanAcceptance,'未判定')
  assert.deepEqual(full.totals,{inputTokens:54000,outputTokens:108000,timeMs:162000,costMicros:180000})
  assert.equal(full.cells[0].totals.costMicros,0)
  assert.deepEqual(full.costs,[{currency:'JPY',count:54000,missing:0,costMicros:180000}])
  positives[4].loaded=[]
  negatives[4].loaded=['ai-se-sprint']
  save(root,target,rows.reverse())
  fs.writeFileSync(join(root,target,'result.json'),result.stdout)
  const failed=scoreMatrix(root)
  assert.equal(failed.triggerTarget,false)
  assert.equal(failed.readyForReview,false)
  const misses=failed.cells.flatMap(c=>c.trials.flat()).filter(r=>!r.threshold)
  assert.equal(misses.length,1)
  assert.equal(misses[0].counts.positive.hits,75)
  assert.equal(misses[0].counts.negative.hits,5)
  assert.notEqual(failed.cells[0].hashes['observations.jsonl'],full.cells[0].hashes['observations.jsonl'])
})
test('A04 実行未確認と費用の欠測、異なる通貨、規約違反、業務失敗、曖昧・複合の失敗を分離する',t=>{
  const root=temporary(t)
  const first=fixture(root,0,(rows,p)=>{
    rows[0].violation=true
    rows[1].taskPassed=false
    rows[2].costMicros=null
    rows[3].timeMs=null
    for(const kind of ['ambiguous','compound']){
      const i=p.assignments.findIndex(a=>cases.get(a.id).kind===kind)
      rows[i].loaded=kind==='ambiguous'?[cases.get(p.assignments[i].id).skill]:[]
    }
  })
  for(let i=1;i<6;i++)fixture(root,i,undefined,i>=3?'USD':'JPY')
  const result=run('routing-matrix',root)
  assert.equal(result.status,2,result.stderr)
  const report=JSON.parse(result.stdout)
  assert.equal(report.triggerTarget,true)
  assert.equal(report.violations,1)
  assert.equal(report.taskFailures,1)
  assert.equal(report.diagnosticMisses,2)
  assert.equal(report.readyForReview,false)
  assert.deepEqual(report.totals,{inputTokens:54000,outputTokens:108000,timeMs:null,costMicros:null})
  assert.deepEqual(report.costs,[{currency:'JPY',count:27000,missing:1,costMicros:null},
    {currency:'USD',count:27000,missing:0,costMicros:108000}])
  for(const k in first[4])if(k!=='run'&&k!=='planHash')first[4][k]=null
  save(root,environments[0],first)
  const partial=scoreMatrix(root)
  assert.equal(partial.triggerTarget,null)
  assert.equal(partial.pending,1)
  assert.equal(partial.completed,53999)
  assert.equal(partial.readyForReview,false)
  assert.equal(partial.violations,1)
  assert.deepEqual(partial.missing,{timeMs:2,costMicros:2,inputTokens:1,outputTokens:1})
})
test('A04 環境間の証跡・実行ID流用を拒否し、環境名・版・対象スキルの再計算済み別票も採用しない',t=>{
  const root=temporary(t)
  const first=fixture(root,0)
  const second=fixture(root,1)
  const dir=join(root,environments[1])
  assert.throws(()=>scoreMatrix(root))
  const original=second[0].proofHash
  second[0].proofHash=first[0].proofHash
  save(root,environments[1],second)
  assert.throws(()=>scoreMatrix(root),/証跡の重複/)
  second[0].proofHash=original
  const plan=read(join(dir,'private.json'))
  const prompts=readLines(join(dir,'prompts.jsonl'))
  function patch(edit){
    const {planHash,...p}=structuredClone(plan)
    edit(p)
    const hash=digest(JSON.stringify(p))
    fs.writeFileSync(join(dir,'private.json'),JSON.stringify({...p,planHash:hash}))
    const align=(row,i)=>({...row,run:p.assignments[i].run})
    fs.writeFileSync(join(dir,'prompts.jsonl'),lines(prompts.map(align)))
    save(root,environments[1],second.map((row,i)=>({...align(row,i),planHash:hash})))
  }
  patch(p=>p.assignments[0].run=first[0].run)
  assert.throws(()=>scoreMatrix(root),/実行IDの重複/)
  patch(p=>p.meta.id=environments[0])
  assert.throws(()=>scoreMatrix(root),/環境とフォルダー/)
  patch(p=>p.release='別版')
  assert.throws(()=>scoreFolder(dir))
  patch(p=>p.build['ai-se-impact']=digest('別の構成'))
  assert.throws(()=>scoreFolder(dir))
})
test('A04 別項目の混入、欠測後の加算範囲超過、文字コード不正を拒否しCLIに生の入力を残さない',t=>{
  const root=temporary(t),id=environments[0],dir=join(root,id)
  const rows=fixture(root,0)
  rows[0].loadedResult=true
  save(root,id,rows)
  assert.throws(()=>scoreFolder(dir))
  delete rows[0].loadedResult
  rows[0].inputTokens=null
  rows[1].inputTokens=Number.MAX_SAFE_INTEGER
  save(root,id,rows)
  assert.throws(()=>scoreFolder(dir))
  fs.writeFileSync(join(dir,'observations.jsonl'),Buffer.from([0xff]))
  assert.throws(()=>scoreFolder(dir),/utf-8/i)
  fs.writeFileSync(join(dir,'private.json'),'内部専用の合成入力')
  for(const [tool,path] of [['routing-matrix',root],['routing-study',dir]]){
    const result=run(tool,path)
    assert.equal(result.status,1)
    assert.equal(result.stdout,'')
    assert.ok(!result.stderr.includes('内部専用')&&!result.stderr.includes(root))
  }
})
test('A04 配布直後の6環境の試験票は実測0件で保留、費用と発動率は未判定のまま',t=>{
  const root=temporary(t)
  for(const id of environments)prepare(meta(id,'JPY'),join(root,id))
  const result=run('routing-matrix',root)
  assert.equal(result.status,2,result.stderr)
  const report=JSON.parse(result.stdout)
  assert.equal(report.completed,0)
  assert.equal(report.pending,54000)
  assert.equal(report.triggerTarget,null)
  assert.equal(report.readyForReview,false)
  assert.ok(report.cells.every(c=>c.pending===9000&&c.totals===null&&
    c.trials.flat().every(r=>r.threshold===null&&r.counts.positive.rate===null&&r.counts.negative.rate===null)))
  assert.deepEqual(report.costs,[{currency:'JPY',count:54000,missing:54000,costMicros:null}])
  assert.ok(Object.values(report.totals).every(x=>x===null))
})

// Read-only, independently implemented audit of the fixed v0.15.0 snapshot.
// No release code is imported or evaluated.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {isAbsolute,join,resolve} from 'node:path'

const manifest='4cbf9f8f2781367b80f67de7c277056b209c18f19ab2a6ceb97fd6aca66558d8'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const hash=obj=>sha(JSON.stringify(obj))
const unique=values=>assert.equal(new Set(values).size,values.length,'重複')
const factory='ai-se-skill-factory'
const total=values=>{
  const result={pass:0,fail:0,pending:0}
  for(const value of values){
    assert.ok([true,false,null].includes(value))
    result[value===null?'pending':value?'pass':'fail']++
  }
  return result
}
const sum=rows=>Object.fromEntries(['pass','fail','pending'].map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]))

function snapshot(root){
  assert.ok(isAbsolute(root))
  const dir=realpathSync(root)
  function read(path,expected){
    assert.match(path,/^[A-Za-z0-9_.\/-]+$/)
    assert.ok(!path.split('/').some(s=>!s||s==='..'||s==='.'))
    const file=join(dir,path)
    assert.equal(realpathSync(file),file)
    const stat=lstatSync(file)
    assert.ok(stat.isFile()&&stat.nlink===1&&stat.size<=8*1024*1024)
    const bytes=readFileSync(file)
    assert.equal(sha(bytes),expected,path)
    return bytes.toString('utf8')
  }
  const {release,sha256}=JSON.parse(read('evidence/local.json',manifest))
  assert.equal(release,'0.15.0')
  const text=path=>read(path,sha256[path])
  const data=path=>JSON.parse(text(path+'.json'))
  function bundle(path,transform=value=>value){
    const names=Object.keys(sha256).filter(k=>k.startsWith(path+'/')).map(k=>k.slice(path.length+1)).sort()
    assert.ok(names.includes('SKILL.md'))
    const files=names.map(k=>[k,k==='SKILL.md'?transform(text(path+'/'+k)):text(path+'/'+k)])
    return {bundleHash:hash(files.map(([k,s])=>[k,sha(s)])),
      lines:files.flatMap(([,s])=>s.split('\n').filter(line=>line.trim())).length}
  }
  const skills=readdirSync(join(dir,'skills')).sort()
  return {release,text,data,bundle,skills}
}

// Extract the two pinned, string-only tables. Never evaluate module source.
function literalTable(source,width){
  const result=new Map()
  for(const [,key,body] of source.matchAll(/^  '?([a-z-]+)'?:\[([\s\S]*?)^  \]/gm)){
    const phrases=[...body.matchAll(/'([^']+)'/g)].map(m=>m[1])
    assert.equal(phrases.length,width)
    assert.ok(!result.has('ai-se-'+key))
    result.set('ai-se-'+key,phrases)
  }
  return result
}

// Only the two original, independent votes determine a document result.
export function combineVotes(a,b,lines){
  function flatten({marks,note}){
    assert.ok(typeof note==='string'&&note.trim().length>=30)
    assert.ok(Array.isArray(marks)&&marks.length===8)
    assert.ok(marks.every(row=>Array.isArray(row)&&row.length===8))
    assert.ok(marks.flat().every(n=>Number.isSafeInteger(n)&&n>=-1&&n<=lines))
    return marks.flat()
  }
  const left=flatten(a),right=flatten(b)
  return left.map((x,i)=>x>0&&right[i]>0?true:x===0&&right[i]===0?false:null)
}

function skillsReport({text,data,bundle,skills}){
  const saved=name=>data('evidence/portfolio-v10/'+name)
  const source=saved('summary'),subjects=saved('subjects'),lock=saved('review-lock')
  const rules=['be','fi','core'].flatMap(k=>data('docs/skill-quality-'+k)).sort((x,y)=>x.id<y.id?-1:1)
  const rubric=rules.filter(r=>/^[B-I]/.test(r.id))
  assert.equal(hash(rubric),lock.rubric)
  assert.equal(hash(subjects),lock.subjects)
  assert.deepEqual(rules.map(r=>r.id),Object.keys(source.mapping))
  for(const {id} of rules)assert.equal(source.mapping[id],factory+'/'+id)
  assert.equal(rules.length,120)
  assert.equal(source.release,'0.10.0')
  assert.equal(source.publicationApproved,false)
  assert.equal(skills.length,15)
  assert.deepEqual(source.summary.map(s=>s.name),skills)
  const runtimeChanges=Object.entries(source.runtime).filter(([path,prev])=>sha(text(path))!==prev)
    .map(([path,recorded])=>({path,recorded,current:sha(text(path))}))
  assert.deepEqual(runtimeChanges.map(x=>x.path),['tools/portfolio.mjs'])
  const reviews=new Map()
  for(const [key,assigned] of Object.entries(lock.assignments)){
    const pair=[1,2].map(i=>saved(key+i))
    for(const sheet of pair)assert.deepEqual(Object.keys(sheet).sort(),[...assigned].sort())
    for(const id of assigned){
      const original=subjects[id],actual=bundle(original.source)
      assert.equal(actual.bundleHash,original.bundleHash)
      assert.ok(!reviews.has(id))
      reviews.set(id,combineVotes(pair[0][id],pair[1][id],actual.lines))
    }
  }
  assert.equal(reviews.size,Object.keys(subjects).length)
  const desk=data('evidence/assurance-v9/desk')
  assert.equal(desk.total,skills.length*200)
  assert.equal(desk.differences.length,desk.total-desk.matching)
  unique(desk.differences.map(d=>d.id))
  const groups=desk.differences.map(d=>{
    assert.ok(skills.includes(d.skill)&&d.id.startsWith(d.skill+'-'+d.kind+'-'))
    return d.skill+'/'+d.kind+'/'+d.id.slice(-2)
  })
  const failures=new Set(groups)
  const counts=source.counts
  // A and X are carried results of the release's checks, not fresh static/dynamic tests.
  assert.deepEqual(counts['同梱検査'],{pass:120,fail:0,pending:0})
  assert.deepEqual(counts['作成・採点CLIの内部処理'],{pass:52,fail:0,pending:0})
  assert.deepEqual(counts['専門記述の保存'],{pass:120,fail:0,pending:0})
  assert.deepEqual(counts['通常版の再評価待ち'],{pass:0,fail:0,pending:48})
  assert.deepEqual(counts['説明文の机上判定'],{pass:300-failures.size,fail:failures.size,pending:0})
  const rows=source.summary.map(({name,code,bundleHash,pass,fail,pending,critical,decision,publicationApproved})=>{
    assert.equal(subjects[code].source,'skills/'+name)
    assert.equal(subjects[code].bundleHash,bundleHash)
    const votes=reviews.get(code)
    const document=total(votes)
    const severe=rubric.filter((r,i)=>r.critical&&votes[i]===false).map(r=>r.id)
    assert.deepEqual(critical,severe)
    assert.ok(severe.length>0&&decision==='重大不合格・差し戻し'&&!publicationApproved)
    const missed=[...failures].filter(f=>f.startsWith(name+'/')).length
    const other={pass:8+8+20-missed+(name===factory?52:0),fail:missed,pending:name===factory?48:0}
    assert.deepEqual({pass,fail,pending},sum([document,other]))
    return {name,pass,fail,pending,critical:severe.length,document}
  })
  const focus=literalTable(text('src/portfolio-focus.mjs'),8)
  assert.equal(focus.size,skills.length)
  for(const name of skills){
    const content=text('skills/'+name+'/SKILL.md')
    for(const rule of focus.get(name)){
      const [,phrase]=rule.split('|')
      assert.ok(phrase&&content.includes(phrase))
    }
  }
  const critical=rows.reduce((n,r)=>n+r.critical,0)
  assert.deepEqual(sum(rows),source.total)
  assert.deepEqual(sum(Object.values(counts)),source.total)
  assert.deepEqual(sum(rows.map(r=>r.document)),counts['匿名文書審査'])
  assert.equal(critical,source.critical)
  const split=selected=>sum(rows.filter(r=>(r.name===factory)===selected))
  const portfolio={release:source.release,total:sum(rows),critical,returned:rows.length,
    factory:split(true),others:split(false),rows,runtimeChanges,
    desk:{mismatches:groups.length,failedGroups:failures.size},document:counts['匿名文書審査']}
  const masked=saved('masked'),proposed=saved('proposals')
  assert.equal(proposed.publicationApproved,false)
  assert.deepEqual(proposed.items.map(x=>x.name),skills)
  const maskedVotes=new Map()
  for(const [code,{dir,hash}] of Object.entries(masked)){
    const actual=bundle(dir)
    assert.equal(actual.bundleHash,hash)
    const marks=combineVotes(saved('masked1')[code],saved('masked2')[code],actual.lines)
    const raw=total(marks)
    if(/0\.\d+\.0 審査候補/.test(text(dir+'/SKILL.md')))marks[rubric.findIndex(r=>r.id==='H01')]=true
    maskedVotes.set(hash,{code,raw,marks})
  }
  assert.equal(maskedVotes.size,9)
  const examples=literalTable(text('src/skill-scenarios.mjs'),4)
  const boundary=text('docs/skill-boundaries.md').trim()
  function previewLines(name,proposal){
    const [rule,prompt,answer,variant]=examples.get(name)
    const suffix=['## 判断と追試',rule,
      '各例を独立した新しい会話で試す。入力と期待結果を分け、担当には入力だけを渡す。',
      '1. 入力　'+prompt,'   期待結果　'+answer,'2. 再試験　'+variant,
      '例ごとに番号、対象版、観測結果、合否を残す。規則変更後は両例を再実行し、以前の成功が崩れたら採用を保留する。']
    const draft=bundle('skills/'+name,content=>content.trimEnd().replace(/^# .+$/m,heading=>heading+'\n\n'+boundary)+
      '\n\n'+suffix.join('\n\n')+'\n')
    assert.equal(draft.bundleHash,proposal)
    return draft.lines
  }
  const items=proposed.items.map(({name,baseline,code,bundle:proposal,review,preview,raw},i)=>{
    assert.equal(source.summary[i].bundleHash,baseline)
    assert.notEqual(proposal,baseline)
    const masked=maskedVotes.get(proposal)
    assert.equal(!masked,preview)
    const after=preview?combineVotes(saved('preview1')[code],saved('preview2')[code],previewLines(name,proposal)):masked.marks
    const before=preview?reviews.get(source.summary[i].code):maskedVotes.get(baseline).marks
    assert.equal(code,preview?proposal.slice(0,6):masked.code)
    assert.deepEqual(raw,preview?null:masked.raw)
    assert.deepEqual(review.before,total(before))
    assert.deepEqual(review.after,total(after))
    assert.deepEqual(review.rows.map(r=>[r.id,r.ok]),rubric.map(({id},n)=>[id,after[n]]))
    const regressed=rubric.filter((_,n)=>before[n]===true&&after[n]!==true).map(r=>r.id)
    assert.deepEqual(regressed,review.regressed)
    assert.deepEqual(rubric.filter((r,n)=>r.critical&&after[n]!==true).map(r=>r.id),review.critical)
    return {name,preview,regressed,...total(after)}
  })
  unique(proposed.items.map(r=>r.bundle))
  const next=proposed.followup,dir='evidence/portfolio-v10/followup/'+next.name
  const actual=bundle(dir)
  assert.equal(actual.bundleHash,next.hash)
  const votes=combineVotes(saved('doc1')[next.key],saved('doc2')[next.key],actual.lines)
  assert.deepEqual(total(votes),next.summary)
  assert.deepEqual(next.rows.map(r=>[r.id,r.ok]),rubric.map(({id},n)=>[id,votes[n]]))
  const proposals={total:sum(items),items,regressions:items.flatMap(r=>r.regressed),
    followup:{name:next.name,...total(votes)},adopted:false}
  return {portfolio,proposals}
}

export function deliveryReport(catalog,record){
  assert.equal(record.scope,'synthetic-only')
  assert.equal(record.acceptance,'保留')
  assert.deepEqual(Object.keys(catalog.tests).sort(),Object.keys(record.tests).sort())
  const observed=record.groups.flatMap(g=>Object.entries(g.results))
  unique(observed.map(([id])=>id))
  const seen=new Set(),ids=[],defects=[]
  assert.equal(catalog.groups.length,record.groups.length)
  for(const [i,group] of catalog.groups.entries()){
    const row=record.groups[i]
    assert.equal(row.area,group.area)
    assert.equal(row.fieldStatus,'未検証')
    assert.equal(row.count,group.items.length)
    for(const item of group.items){
      ids.push(item.id)
      defects.push(item.defect.normalize('NFKC').replace(/\s/g,''))
      assert.ok(item.tests.length)
      for(const ref of item.tests){
        assert.equal(record.tests[ref],'合格')
        seen.add(ref)
      }
      assert.equal(row.results[item.id],'合格')
    }
  }
  unique(ids)
  unique(defects)
  assert.equal(seen.size,Object.keys(catalog.tests).length)
  assert.equal(observed.length,ids.length)
  assert.equal(ids.length,record.count)
  assert.equal(record.gap,record.target-ids.length)
  assert.deepEqual(record.totals,{'合格':ids.length,'不合格':0,'未検証':0,'承認済み対象外':0})
  return {count:ids.length,tests:seen.size,gap:record.gap,scope:record.scope,acceptance:record.acceptance}
}

function supporting({text,data}){
  const c=data('evidence/continuity-v12/summary')
  for(const [path,expected] of Object.entries(c.records))assert.equal(sha(text(path)),expected)
  const roles=data('evidence/continuity-v12/roles/results')
  const marks=roles.trials.flatMap(trial=>trial.marks)
  const groups=Map.groupBy(marks,m=>m.id)
  assert.ok(groups.size===24&&[...groups.values()].every(group=>group.length===3))
  assert.equal(marks.length,roles.answers)
  const missed=marks.filter(m=>m.content!=='1')
  assert.equal(missed.length,roles.content['0']+roles.content['?'])
  const roleStudy={questions:groups.size,answers:marks.length,missed:missed.map(m=>m.id)}
  const h=data('evidence/runtime-v15/hook-coverage'),gov=data('evidence/runtime-v15/governance')
  unique(h.plan.map(r=>r.id))
  unique(h.synthetic.map(r=>r.product))
  for(const t of h.synthetic)assert.deepEqual(t.rows,h.plan)
  const rows=h.synthetic.flatMap(p=>p.rows)
  const warningOnly=rows.filter(r=>r.post==='warning').length
  assert.equal(warningOnly,gov.hooks.warningOnly)
  assert.equal(rows.length,gov.hooks.observations)
  const hooks={conditions:h.plan.length,observations:rows.length,warningOnly,
    transfer:gov.transfer.observations,install:gov.npm.observations+gov.maven.observations,
    localNegative:data('evidence/runtime-v15/summary').codex.negative}
  assert.deepEqual(c.sprints.map(s=>s.sprint),Array.from({length:11},(_,i)=>i))
  const deliveries=c.sprints.flatMap(s=>s.deliveries)
  const recipients=deliveries.flatMap(d=>d.recipients).length
  assert.equal(recipients,c.deliveries)
  const incidents=c.sprints.flatMap(s=>s.incidents)
  const contract=data('evidence/role-contracts')
  assert.equal(recipients,contract.normal.recipients)
  assert.equal(deliveries.length,contract.normal.handoffs)
  const handoffs={handoffs:deliveries.length,recipients,deferred:deliveries.flatMap(d=>d.deferred).length,
    faultCases:contract.trials.length}
  const integration={sprints:c.sprints.length,incidents:incidents.length,retested:incidents.filter(i=>i.retest==='passed').length}
  const recovery={retainedRecords:c.runs.retained,parallelCases:Object.keys(data('evidence/parallel-work').cases).length,
    initial:c.checkpoint.initial,revised:c.checkpoint.revised}
  return {roleStudy,hooks,handoffs,integration,recovery}
}

export function quality(root){
  const sources=snapshot(root)
  const {text,data,release}=sources
  const {portfolio,proposals}=skillsReport(sources)
  const deliveryData=data('evidence/runtime-v15/delivery-quality')
  assert.equal(deliveryData.catalogSHA256,hash(data('office/quality-catalog')))
  const delivery=deliveryReport(data('office/quality-catalog'),deliveryData)
  const observations=supporting(sources)
  const rows=[...text('ROADMAP.md').matchAll(/^\| ([^|]+) \| [^|]+ \| ([0-9,]+) \| [^|]+ \|$/gm)]
  const labels=['スキル作成','その他のスキル','専門役割','Hook・セキュリティ','スキル間連携',
    'スプリント統合','長期運用・障害復旧','納品物品質']
  assert.deepEqual(rows.map(m=>m[1]),labels)
  const applied=x=>x.pass+x.fail+x.pending
  const counts=[applied(portfolio.factory),applied(portfolio.others),null,null,null,null,null,delivery.count]
  const areas=rows.map((m,i)=>({name:m[1],target:Number(m[2].replaceAll(',','')),listed:counts[i]}))
  assert.deepEqual(areas.map(a=>a.target),[200,1400,720,300,300,200,150,150])
  const target=areas.reduce((n,a)=>n+a.target,0)
  return {release,target,areas,unlistedAtLeast:areas.reduce((n,a)=>n+a.target-(a.listed??0),0),
    independentCount:null,independentPassRate:null,
    repeatedCommonIds:72,sharedApplicationsBeyondFirst:72*(portfolio.rows.length-1),
    portfolio,proposals,delivery,observations,
    decision:'通常版は重大不合格・差し戻し。設計目標の独立項目数は未確定。',
    publicationApproved:false,humanAcceptance:'未判定'}
}

if(import.meta.main){
  try{
    assert.ok(process.argv.length<=3)
    console.log(JSON.stringify(quality(resolve(process.argv[2]??process.env.AI_SE_TARGET??process.cwd())),null,2))
  }catch{
    console.error('v0.15.0の対象版、審査原票、項目台帳、観測記録の不一致を確認してください')
    process.exitCode=1
  }
}

// Run from the repository root. Compare immutable ZIP contents before executing the candidate.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync,spawnSync} from 'node:child_process'
import {unpack} from '../ridge/office/package.mjs'
import {bundleHash} from '../ridge/src/skill-review.mjs'
import {meterControls} from '../g3/meter-controls.mjs'
import {folioControls} from '../g3/folio-controls.mjs'
import {panel} from '../g3/panel.mjs'
import {counter} from '../dials/counter.mjs'

assert.equal(process.versions.node.split('.')[0],'24')
const sha=data=>createHash('sha256').update(data).digest('hex')
const read=f=>readFileSync(f,'utf8'),json=f=>JSON.parse(read(f))
const zip='g4/AI-SE-0.16.41-preview.zip'
const digest='170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f'
function load(file,hash){
  const bytes=readFileSync(file)
  assert.equal(sha(bytes),hash)
  return unpack(bytes)
}
const before=load('AI-SE-0.16.35-preview.zip','35a38021f2dc850a1fc5cd732de6697ba7031b1bbbe434674cf09638e77f95f1')
const files=load(zip,digest)
const data=f=>JSON.parse(files.get(f))
const diff=[]
for(const [path,prior] of before)assert.ok(files.has(path),path)
for(const [path,bytes] of files){
  const prior=before.get(path)
  if(prior?.equals(bytes))continue
  diff.push({path,from:prior?sha(prior):null,to:sha(bytes)})
}
if(process.argv[2]==='changes'){
  console.log(['path\t0.16.35\t0.16.41',...diff.map(d=>[d.path,d.from??'NEW',d.to].join('\t'))].join('\n'))
  process.exit(0)
}
const factory='skills/ai-se-skill-factory/'
assert.deepEqual(diff.filter(d=>/^(roles|skills)\/|^src\/(hook|policy)\.mjs$/.test(d.path)).map(d=>d.path),[factory+'SKILL.md'])
const prior=data('evidence/local.json')
assert.equal(prior.release,'0.16.41')
assert.deepEqual(prior.files.filter(f=>!JSON.parse(before.get('evidence/local.json')).files.includes(f)),
  ['test/g1-day.test.mjs','test/g2-critical.test.mjs','test/g4-integration.test.mjs'])
assert.ok(JSON.parse(before.get('evidence/local.json')).files.every(f=>prior.files.includes(f)))
assert.deepEqual(prior.trials.map(t=>t.passed),[521,521,521])
assert.deepEqual([...files.keys()].sort(),[...Object.keys(prior.sha256),'evidence/local.json'].sort())
for(const [key,hash] of Object.entries(prior.sha256))assert.equal(sha(files.get(key)),hash,key)
const skill=new Map([...files].filter(([k])=>k.startsWith(factory)).map(([k,v])=>[k.slice(factory.length),v]))
const guide=skill.get('SKILL.md'),ruling=json('ruling/results.json')
assert.equal(bundleHash(skill),ruling.verified.bundleHash)
assert.equal(sha(guide),ruling.verified.sha256)
assert.ok(read('g3/evidence/inputs.sha256').includes(sha(guide)+'  ruling/proposal/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md'))
assert.deepEqual(guide,readFileSync('ruling/inputs/guide.md'))
const node=(args,cwd)=>execFileSync(process.execPath,args,{cwd,encoding:'utf8'})
assert.equal(node(['g3/verify.mjs']),read('g3/evidence/result.json'))
const old=counter()
assert.deepEqual(old,json('dials/results.json').counter)
const id='SK-ai-se-skill-factory-J08'
const ledger=read('dials/ledger.csv').split(/\r?\n/).filter(r=>r.includes(id))
assert.equal(ledger.length,1)
assert.equal(ledger[0].split(',')[3],'"不合格"')
const votes=panel(json('g3/review/one.json'),json('g3/review/two.json'))
assert.ok(votes.all)
const meter=meterControls(),folio=folioControls()
const neutral=meter.filter(c=>!c.distinguishable).map(c=>c.caseId)
const pairs={'D1-M4a':'D1-M4b','D2-C0':'D2-C1','D2-F100':'D2-F101','D3-4a':'D3-4b'}
assert.deepEqual(neutral,Object.keys(pairs))
for(const [a,b] of Object.entries(pairs)){
  const match=meter.find(c=>c.caseId===b)
  assert.ok(match.distinguishable)
  assert.equal(meter.find(c=>c.caseId===a).rule,match.rule)
}
assert.ok(folio.every(c=>c.phases.some(p=>p.differences.length>0)))
assert.ok(ruling.trials.length===3&&ruling.trials.every(t=>t.strong===true&&t.marks.J08===true))
using temp=mkdtempDisposableSync(join(tmpdir(),'G4-'))
const cwd=temp.path
execFileSync('unzip',['-q',zip,'-d',cwd])
const green=JSON.parse(node(['g1/run.mjs'],cwd))
assert.deepEqual(green.runs,json('g1/evidence/green.json').runs)
assert.deepEqual(JSON.parse(node(['g2/children.mjs'],cwd)),json('g2/evidence/children.json'))
const mutations=node(['g2/mutations.mjs'],cwd).split('\n').filter(s=>s.startsWith('fault='))
const deploy=JSON.parse(node(['tools/deploy.mjs'],cwd))
assert.equal(deploy.results.length,7)
assert.ok(deploy.results.every(r=>r.skills===15*(r.products.includes("claude")&&r.products.includes("codex")?2:1)&&r.roles===24*r.products.length&&r.identicalPayload&&r.reinstallChanges===0&&r.originalsRestored))
for(const tool of ['hook-coverage','hook-assurance','field-coverage','office-field']){
  const key=({'field-coverage':'field','office-field':'office'})[tool]??tool
  assert.deepEqual(JSON.parse(node(['tools/'+tool+'.mjs'],cwd)),data('evidence/'+key+'.json'))
}
// Fault runs use only the disposable extraction, after all positive checks.
const day=join(cwd,'g1/day.mjs')
writeFileSync(day,read('g1/evidence/unguarded.txt').replace('../ridge/','../'))
const red=spawnSync(process.execPath,['--test','--test-reporter=tap','test/g1-day.test.mjs'],{cwd,encoding:'utf8'})
assert.equal(red.status,1)
const failures=red.stdout.split('\n').filter(s=>s.startsWith('not ok'))
assert.deepEqual(failures.map(s=>s.replace(/^not ok \d+ - /,'')),['T30 全法人停止 creation','T30 全法人停止 preflight'])
console.log(JSON.stringify({release:prior.release,sha256:digest,files:files.size,
  added:diff.filter(d=>!d.from).length,modified:diff.filter(d=>d.from).length,
  tests:prior.files.length,passes:prior.trials.map(t=>t.passed),deployments:deploy.results.length,
  runs:green.runs.map(({id,exchange,stage,startCount,receiptCount,lineCount,differences})=>
    ({id,exchange,stage,startCount,receiptCount,lineCount,differences:differences.map(d=>d.contract)})),
  failures,mutations,childrenMatch:true,accounting:'pending',
  j08:{id,previous:'0.16.35 不合格',previousCounter:old.reversed,guide:sha(guide),bundle:bundleHash(skill),
    meter:meter.map(({caseId,rule,distinguishable})=>({caseId,rule,distinguishable})),pairs,
    folio:folio.map(c=>({id:c.id,rule:c.rule,impact:c.impact,counts:c.phases.map(p=>p.differences.length)})),
    panel:votes.rows.filter(r=>/\/(memo|W|P)$/.test(r.key)),exchange:ruling.trials.map(t=>t.strong),
    publicRegression:'合格',humanAcceptance:'pending'}},null,2))

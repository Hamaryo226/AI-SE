// Check traceability, names, evidence references and recorded totals. No automatic acceptance.
import {createHash} from 'node:crypto'
import {readFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {unpack} from '../../ridge/office/package.mjs'
import {digest} from './candidate.mjs'
const dir=import.meta.dirname
const bytes=f=>readFileSync(join(dir,f))
const load=f=>JSON.parse(bytes(f))
const hash=b=>createHash('sha256').update(b).digest('hex')
const archive=bytes('AI-SE-0.16.42-preview.zip')
assert.equal(hash(archive),digest)
const zip=unpack(archive)
const table=(s,re)=>s.toString().split('\n').filter(line=>line.startsWith('| ')).map(l=>l.split('|').slice(1,-1).map(v=>v.trim())).filter(c=>re.test(c[0]))
const audit=bytes('audit.md')
const findings=table(audit,/^[A-Z]-\d\d$/)
const original=table(bytes('../../cross-review/response.md'),/^[A-Z]-\d\d$/)
const source=table(bytes('../2026-12-15/audit.md'),/^[A-Z]-\d\d$/)
const fields=([id,...rest])=>[id,...(rest[0].startsWith('P')?rest:['P1',...rest])]
const issues=findings.map(fields)
assert.equal(issues.length,25)
assert.equal(new Set(issues.map(a=>a[0])).size,25)
assert.deepEqual(issues.map(a=>a.slice(0,2)),original.map(a=>a.slice(0,2)))
assert.deepEqual(issues.map(a=>a.slice(0,3)),source.map(fields).map(a=>a.slice(0,3)))
const priorities=['P1','P2','P3'].map(p=>issues.filter(a=>a[1]===p).length)
assert.deepEqual(priorities,[8,15,2])
const docs=['requirements','acceptance','plan'].map(n=>zip.get('docs/'+n+'.md'))
const req=table(docs[0],/^R\d\d$/).map(r=>r[0])
const criteria=table(docs[1],/^A\d\d$/).map(r=>r.slice(0,2))
const sprints=table(docs[2],/^\d+$/).map(r=>r.slice(0,2))
assert.deepEqual([req.length,criteria.length,sprints.length],[11,10,11])
assert.deepEqual([...new Set(criteria.flatMap(a=>a[1].split('・')))].sort(),req)
assert.deepEqual(sprints.map(r=>Number(r[0])),Array.from({length:11},(_,i)=>i))
const gates=table(audit,/^A\d\d$/),stages=table(audit,/^\d+$/)
assert.deepEqual(gates.map(a=>a.slice(0,2)),criteria)
assert.deepEqual(stages.map(a=>a.slice(0,2)),sprints)
for(const r of issues)for(const a of r[2].split('・'))assert.ok(criteria.some(c=>c[0]===a),a)
const evidence={}
for(const row of [...issues,...gates,...stages]){
  const refs=[...row.join(' ').matchAll(/\]\(([^)]+)\)/g)].map(m=>m[1])
  assert.ok(refs.length&&row.at(-1).length>5,row[0])
  for(const ref of refs)if(statSync(join(dir,ref)).isFile())evidence[ref]=hash(bytes(ref))
}
const summary=load('evidence/sealed/summary.json')
assert.equal(summary.hash,digest)
assert.equal(summary.files,zip.size)
assert.equal(summary.release,'0.16.42')
assert.deepEqual(summary.trials.map(t=>t.passed),[521,521,521])
assert.equal(new Set(summary.trials.map(t=>t.testsHash)).size,1)
assert.deepEqual([summary.latestPayloadChanges,summary.latestStateChanges,summary.upgradeCases],[0,14,84])
const changes=load('evidence/archive-reference.json').results
assert.deepEqual([changes.length,changes.flatMap(r=>r.sets).length,changes.reduce((n,r)=>n+r.payload,0)],[12,84,555])
const j=load('evidence/sealed/public-j08.json')
assert.deepEqual([summary.publicJ08,j.publicRegression,j.humanAcceptance],['合格','合格','pending'])
const m=load('evidence/mutations.json').results
assert.deepEqual([m.length,m.filter(r=>r.previous==='missed').length,m.filter(r=>r.revised==='detected').length],[17,15,17])
const tests=load('review-18/checks.json')
const raw=load('observed/run.json')
const toKey=t=>[t.file,t.line,t.name,t.checks.map(c=>[c.n,c.code])]
assert.deepEqual(tests.rows.map(toKey),raw.tests.map(toKey))
const unclassified=tests.rows.filter(t=>t.checks.some(c=>c.kind==='未分類'))
assert.ok(issues.find(a=>a[0]==='T-01')[3].includes(unclassified.length+'試験'+tests.summary.remaining+'組'))
const checks=tests.rows.flatMap(t=>t.checks)
assert.deepEqual([tests.rows.length,checks.length,unclassified.length,checks.filter(c=>c.kind==='未分類').length],[521,3126,223,678])
const g6=load('preflight/summary.json')
assert.equal(g6.zip,digest)
assert.deepEqual([g6.ledger.rows,g6.ledger.authorized,g6.fieldMissing,g6.handoffsMissing,g6.pilotMissing,g6.mainMissing,g6.officeMissing,g6.recoveryScenarios],[13,0,66,12,72,54000,24,8])
assert.equal(g6.actualProductRuns,0)
assert.equal(g6.humanAcceptance,'pending')
for(const [f,n] of [['comparison',200],['recovery',8],['pilot',72]]){
  const packet=load('preflight/g6/'+f+'.json')
  assert.deepEqual([packet.zipSHA256,packet.authorized,(packet.rows??packet.assignments).length],[digest,false,n])
}
console.log(JSON.stringify({candidate:digest,priorities,issues:issues.map(([id,priority,scope])=>({id,priority,acceptance:scope.split('・')})),
  requirements:req.map(id=>({id,gates:criteria.filter(r=>r[1].split('・').includes(id)).map(r=>r[0])})),criteria,sprints,
  evidence,local:tests.summary,g6,status:'hold',humanAcceptance:'pending',releaseApproved:false},null,2))

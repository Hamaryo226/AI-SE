// Local integrity check, no product invocation or rewriting of sealed artifacts.
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs'
import {join,dirname,resolve,relative} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {digest} from './candidate.mjs'
const dir=import.meta.dirname
const root=resolve(dir,'../..')
const read=f=>readFileSync(join(dir,f))
const json=f=>JSON.parse(read(f))
const hash=b=>createHash('sha256').update(b).digest('hex')
const zip='AI-SE-0.16.42-preview.zip'
const baseline='../../g4/AI-SE-0.16.41-preview.zip'
assert.equal(hash(read(baseline)),'170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f')
assert.equal(hash(read(zip)),digest)
const manifests=['evidence/start.sha256','evidence/morning.sha256','evidence/M02.sha256',...[10,11,13,14,16,17,18,19].map(n=>'evidence/checks-'+n+'.sha256'),zip+'.sha256','handoff.sha256']
const checks={}
const absentLocalCaches=[]
let all=[]
for(const f of manifests){
  const lines=read(f).toString().trimEnd().split('\n')
  const paths=lines.map(l=>{
    const m=l.match(/^([0-9a-f]{64})  (.+)$/)
    assert.ok(m,f)
    const p=resolve(root,m[2])
    assert.ok(p.startsWith(root+'/'))
    // Only the original machine's fontconfig cache is absent in a Git checkout.
    if(f==='evidence/start.sha256' && /^cache\/(?:CACHEDIR\.TAG|[a-f0-9]{32}-le64\.cache-9)$/.test(m[2]) && !existsSync(p)){
      absentLocalCaches.push(m[2])
      return relative(dir,p)
    }
    assert.equal(hash(readFileSync(p)),m[1],m[2])
    return relative(dir,p)
  })
  assert.equal(new Set(paths).size,paths.length)
  if(f==='handoff.sha256')all=paths
  checks[f]=paths.length
}
assert.equal(checks['evidence/start.sha256'],260)
assert.ok(absentLocalCaches.length<=5)
const files=readdirSync(dir,{recursive:true}).filter(p=>statSync(join(dir,p)).isFile()&&p!=='handoff.sha256')
assert.deepEqual(files.toSorted(),all.toSorted())
let links=0
for(const f of files.filter(p=>p.endsWith('.md'))){
  for(const [,ref] of read(f).toString().matchAll(/\]\(([^)]+)\)/g)){
    const target=resolve(dir,dirname(f),ref.split('#')[0])
    assert.ok(target.startsWith(root+'/')&&statSync(target).size>=0,ref)
    links++
  }
}
const run=execFileSync(process.execPath,[join(dir,'audit-check.mjs')],{cwd:root})
assert.ok(run.equals(read('evidence/audit.json')))
const audit=json('evidence/audit.json')
assert.equal(audit.status,'hold')
const rebuild=read('evidence/reproduce.log').toString().trimEnd().split('\n')
assert.deepEqual(rebuild.slice(-2),['Byte-for-byte rebuild OK',digest])
const tap=read('evidence/regression.tap').toString()
for(const key of ['tests 521','pass 521','fail 0','cancelled 0','skipped 0','todo 0'])assert.ok(tap.includes('\n# '+key+'\n'))
assert.equal(json('evidence/pack.json').sha256,digest)
assert.equal(json('evidence/T38.json').proposal.sha256,hash(read('T38.patch')))
const independent=json('evidence/migration-reference.json')
assert.equal(independent.stages,20)
assert.equal(independent.probes.filter(p=>p.targetedTest==='missed'&&p.proposedTest==='detected').length,2)
console.log(JSON.stringify({candidate:digest,initial:checks['evidence/start.sha256']-absentLocalCaches.length,absentLocalCaches,handoffFiles:all.length,links,
  priorities:audit.priorities,requirements:audit.requirements.length,criteria:audit.criteria.length,sprints:audit.sprints.length,
  unclassified:audit.local.remaining,authorized:audit.g6.ledger.authorized,acceptance:audit.status},null,2))

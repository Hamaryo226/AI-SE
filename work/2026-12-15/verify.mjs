// Snapshot verification. This is not a release gate or a field test.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,existsSync,readdirSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {audit} from '../../g5/verify.mjs'
const base=dirname(fileURLToPath(import.meta.url))
const read=p=>readFileSync(join(base,p),'utf8')
const json=p=>JSON.parse(read(p))
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const zip=sha('g4/AI-SE-0.16.41-preview.zip')
assert.equal(zip,'170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f')
const day='ROADMAP-2026-12-15.md'
const start=read('evidence/start.sha256').trimEnd().split('\n')
for(const line of start){
  const p=line.slice(66)
  assert.equal(sha(p===day?join(base,'evidence/start.txt'):p),line.slice(0,64),p)
}
const roadmap=read('../../'+day)
assert.equal(roadmap.match(/^- \[x\]/gm).length,5)
assert.equal(roadmap.replace(/## 実行結果[\s\S]*?(?=## 朝の時点)/,'').replaceAll('- [x]','- [ ]'),read('evidence/start.txt'))
const rows=(path,re)=>read(path).split('\n').filter(l=>re.test(l)).map(l=>l.split('|').slice(1,-1).map(s=>s.trim()))
const pairs=(p,re)=>rows(p,re).map(r=>r.slice(0,2))
const auditRows=pairs('audit.md',/^\| [A-Z]-\d\d /)
assert.deepEqual(auditRows.map(r=>r[0]),pairs('../../cross-review/response.md',/^\| [A-Z]-\d\d /).map(r=>r[0]))
const priorities=pairs('../../cross-review/response.md',/^\| [A-Z]-\d\d /).map(r=>r[1])
assert.deepEqual(auditRows.map((r,i)=>i<8?'P1':r[1]),priorities)
assert.equal(new Set(auditRows.map(r=>r[0])).size,25)
assert.deepEqual(priorities.reduce((a,p)=>(a[p]=(a[p]??0)+1,a),{}),{P1:8,P2:15,P3:2})
const acceptance=pairs('audit.md',/^\| A\d\d /)
assert.deepEqual(acceptance,pairs('../../ridge/docs/acceptance.md',/^\| A\d\d /))
assert.equal(acceptance.length,10)
const ledger=audit(read('readiness.md'))
assert.deepEqual(ledger,json('../../g5/evidence/result.json').ledger)
assert.ok(read('readiness.md').includes(zip))
const run=json('observed/run.json')
assert.equal(run.hash,zip)
assert.equal(run.tests.length,521)
const classification=json('classification.json')
assert.deepEqual([classification.index.length,classification.extra.length],[72,9])
assert.equal(rows('members.md',/^\| T\d\d /).length,52)
const gaps=json('observed/gaps.json')
assert.equal(gaps.sha,zip)
assert.equal(Object.values(gaps).filter(x=>x.additionalCheck==='rejected').length,4)
const field=json('g6/field-empty.json'),office=json('g6/office-empty.json')
assert.deepEqual([field.release,field.recorded,field.unverified,field.handoffs.missing.length,field.readyForReview],['0.16.41',0,66,12,false])
assert.deepEqual([office.release,office.deliverables.recorded,office.deliverables.unverified,office.readyForReview],['0.16.41',0,24,false])
for(const id of field.cells.map(c=>c.id)){
  for(const suffix of ['','-coverage']){
    const s=json('g6/field/'+id+suffix+'.json')
    assert.deepEqual([s.id,s.release,s.tests.length],[id,'0.16.41',11])
  }
}
for(const row of office.results)assert.equal(sha(join(base,'g6/office',row.id+'.json')),row.sheetSHA256)
const probes=json('g6/synthetic.json')
assert.equal(probes.fieldCredit,0)
assert.equal(probes.zipSHA256,zip)
assert.deepEqual(Object.values(probes.probes).filter(v=>v==='rejected').length,3)
assert.equal(probes.probes.missing.unverified,1)
assert.equal(probes.probes.lateDeny.failed,1)
for(const name of ['comparison','pilot','recovery']){
  const obj=json('g6/'+name+'.json')
  assert.equal(obj.zipSHA256,zip)
  assert.equal(obj.authorized,false)
  if(name==='comparison'){
    const keys=obj.assignments.map(r=>[r.slot,r.variant,r.trial].join('/'))
    assert.deepEqual([keys.length,new Set(keys).size],[200,200])
    assert.ok(obj.assignments.every(r=>r.taskHash===null&&r.reviewer===null))
  }else if(name==='pilot'){
    assert.deepEqual([obj.rows.length,new Set(obj.rows.map(r=>r.id)).size,obj.recorded],[72,72,0])
    for(const {id} of field.cells){
      const list=obj.rows.filter(r=>r.environment===id)
      assert.equal(list.length,12)
      assert.equal(new Set(list.map(r=>r.prompt)).size,4)
      assert.equal(new Set(list.map(r=>r.prompt+r.trial)).size,12)
      assert.ok(list.every(r=>r.loaded===null&&r.quality===null&&r.approvalId===null))
    }
  }else{
    assert.equal(obj.rows.length,8)
    assert.ok(obj.rows.every(r=>r.actual===null&&r.approvalId===null))
  }
}
let links=0
for(const file of ['../../'+day,...readdirSync(base,{recursive:true}).filter(p=>p.endsWith('.md'))]){
  const contents=read(file)
  assert.doesNotMatch(contents,/[ \t]+$/m)
  for(const [,link] of contents.matchAll(/\]\(([^)]+)\)/g)){
    assert.ok(existsSync(resolve(base,dirname(file),link)),file+' '+link)
    links++
  }
}
console.log(JSON.stringify({zip,priorFilesUnchanged:start.length-1,ledger,priorities:{P1:8,P2:15,P3:2},acceptance:acceptance.length,links,fieldCredit:0,formalAcceptance:'保留'},null,2))

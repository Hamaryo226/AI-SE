// Check the sealed candidate in isolation. Always supply a fresh evidence directory.
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempDisposableSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {unpack} from '../../ridge/office/package.mjs'
const base=import.meta.dirname
const out=resolve(process.argv[2])
mkdirSync(out)
const sha=b=>createHash('sha256').update(b).digest('hex')
const read=p=>readFileSync(p,'utf8')
const save=(name,obj)=>writeFileSync(join(out,name),typeof obj==='string'?obj:JSON.stringify(obj,null,2)+'\n',{flag:'wx'})
const archive=(file,expected)=>{
  const bytes=readFileSync(file)
  assert.equal(sha(bytes),expected)
  return unpack(bytes)
}
const orig='g4/AI-SE-0.16.41-preview.zip'
const old=archive(orig,'170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f')
const zip=join(base,'AI-SE-0.16.42-preview.zip')
const hash=read(zip+'.sha256').split(' ')[0]
const files=archive(zip,hash)
const record=p=>JSON.parse(files.get(p))
const report=record('evidence/local.json')
assert.equal(report.release,'0.16.42')
assert.deepEqual(report.files,JSON.parse(old.get('evidence/local.json')).files)
assert.deepEqual(report.trials.map(r=>r.passed),[521,521,521])
assert.deepEqual([...files.keys()].sort(),[...Object.keys(report.sha256),'evidence/local.json'].sort())
for(const [file,digest] of Object.entries(report.sha256))assert.equal(sha(files.get(file)),digest,file)
const changes=[]
for(const name of old.keys())assert.ok(files.has(name),name)
for(const [name,b] of files){
  const a=old.get(name)
  if(a?.equals(b))continue
  assert.ok(!/^(skills|roles|lab|g1|g2|member-system)\//.test(name),name)
  if(name.startsWith('src/'))assert.equal(name,'src/distribution.mjs')
  changes.push([name,a?sha(a):'NEW',sha(b)])
}
assert.deepEqual(changes.filter(c=>c[1]==='NEW').map(c=>c[0]),['evidence/upgrade-1641.json'])
assert.equal(files.get('src/distribution.mjs').toString().replace('0.16.42','0.16.41'),old.get('src/distribution.mjs').toString())
save('changes.tsv',[['path','0.16.41','0.16.42'],...changes].map(r=>r.join('\t')).join('\n')+'\n')
const tools=(args,cwd)=>execFileSync(process.execPath,args,{cwd,encoding:'utf8',maxBuffer:8*1024*1024})
// Prior evaluation is transferable only for the exact same source bundle.
const j08=JSON.parse(tools(['g4/check.mjs'])).j08
assert.deepEqual(j08,JSON.parse(read('g4/evidence/result.json')).j08)
assert.equal(sha(files.get('skills/ai-se-skill-factory/SKILL.md')),j08.guide)
assert.equal(j08.publicRegression,'合格')
save('public-j08.json',j08)
using temp=mkdtempDisposableSync(join(tmpdir(),'ai-se-42-check-'))
const cwd=temp.path
execFileSync('unzip',['-q',zip,'-d',cwd])
const run=(...args)=>JSON.parse(tools(args,cwd))
const inventory=run(resolve('g4/independent/inventory.mjs'))
assert.deepEqual(inventory,JSON.parse(read('g4/independent/inventory.json')))
save('inventory.json',inventory)
assert.deepEqual(run('g1/run.mjs').runs,JSON.parse(read('g1/evidence/green.json')).runs)
assert.deepEqual(run('g2/children.mjs'),JSON.parse(read('g2/evidence/children.json')))
const faults=tools(['g2/mutations.mjs'],cwd).split('\n').filter(l=>l.startsWith('fault='))
assert.deepEqual(faults,['fault=none exit=0','fault=hook exit=1','fault=lookup exit=1','fault=payment exit=1','fault=none exit=0'])
for(const [tool,key] of [['field-coverage','field'],['office-field','office'],['deploy','deploy'],['hook-assurance','hook-assurance'],['hook-coverage','hook-coverage']]){
  assert.deepEqual(run('tools/'+tool+'.mjs'),record('evidence/'+key+'.json'))
}
const upgrades=[...files.keys()].filter(p=>/^evidence\/upgrade(-\d+)?\.json$/.test(p)).map(record)
assert.equal(new Set(upgrades.map(r=>r.previous)).size,12)
const count=upgrades.reduce((n,r)=>{
  assert.equal(r.release,report.release)
  assert.equal(r.verifiedPlans.length,7)
  assert.ok(r.originalFilesRestored&&r.updateAndRollback&&!r.productExecution&&r.interruptedFleet.restoredProjects===7)
  return n+r.verifiedPlans.length
},0)
const last=run('tools/upgrade.mjs',resolve(orig))
assert.deepEqual(last,record('evidence/upgrade-1641.json'))
assert.equal(last.verifiedPayloadChanges,0)
writeFileSync(join(cwd,'g1/day.mjs'),read('g1/evidence/unguarded.txt').replace('../ridge/','../'))
const red=spawnSync(process.execPath,['--test','--test-reporter=tap','test/g1-day.test.mjs'],{cwd,encoding:'utf8'})
assert.equal(red.status,1)
const failures=red.stdout.split('\n').filter(l=>l.startsWith('not ok')).map(s=>s.replace(/^not ok \d+ - /,''))
assert.deepEqual(failures,['T30 全法人停止 creation','T30 全法人停止 preflight'])
save('summary.json',{release:report.release,hash,files:files.size,changed:changes.length-1,added:1,
  trials:report.trials,skills:inventory.skills.length,roles:inventory.roles.length,upgradeCases:count,
  latestPayloadChanges:last.verifiedPayloadChanges,latestStateChanges:last.verifiedStateChanges,
  failures,faults,publicJ08:j08.publicRegression,humanApproval:'pending',fieldCredit:0})
console.log(read(join(out,'summary.json')))

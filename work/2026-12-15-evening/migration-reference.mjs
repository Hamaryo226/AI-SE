import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {candidate,digest} from './candidate.mjs'
using tmp=mkdtempDisposableSync(join(tmpdir(),'aise-A03-'))
const cwd=tmp.path
candidate(cwd)
const path=join(cwd,'lab/model.mjs')
const original=readFileSync(path,'utf8')
const raw=[
  ['A','01','00001234','000000001234',1005,'K0001'],
  ['A','02','00000001','000000000001',8499,'K0002'],
  ['B','01','00001234','000000001234',5000,'K0003'],
  ['B','02','99999999','000099999999',1100,'K0004']
]
const data=raw.map(([tenant,branch,memberId,,feeYen,contract])=>({tenant,branch,memberId,feeYen,contract}))
const rows=raw.map(([tenant,branch,,memberId,feeYen,contract])=>({tenant,branch,memberId,feeYen,contract}))
const register=raw.map(([tenant,,legacyId,memberId])=>({tenant,legacyId,memberId}))
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const snap=hash(data)
function check(cp,n){
  assert.deepEqual(cp,{snapshot:snap,rows:rows.slice(0,n),register:register.slice(0,n),complete:n===4})
}
const load=key=>import(pathToFileURL(path)+'?'+key)
const {fixture,migrate,rollback}=await load('base')
assert.deepEqual(fixture(),data)
const partitions=[]
for(let mask=0;mask<8;mask++){
  const stops=[1,2,3].filter(i=>mask&(1<<(i-1))).concat(4)
  let from=0,prior=null
  for(const n of stops){
    const before=JSON.stringify(prior)
    const next=migrate(data,prior,n-from)
    assert.equal(JSON.stringify(prior),before)
    check(next,n)
    prior=JSON.parse(JSON.stringify(next))
    from=n
  }
  check(migrate(data,prior),4)
  assert.deepEqual(rollback(prior,data),data)
  assert.equal(hash(data),snap)
  partitions.push(stops)
}
const probes=[]
const testPath=join(cwd,'test/lab.test.mjs')
const initialTest=readFileSync(testPath,'utf8')
const anchor='    const complete = migrate(source, checkpoint);'
assert.equal(initialTest.split(anchor).length,2)
const declarations=[
  '  // Independently enumerated from the four legacy records, with tenant-scoped mappings.',
  '  const expectedRows = '+JSON.stringify(rows,null,2).replaceAll('\n','\n  ')+';',
  '  const expectedRegister = '+JSON.stringify(register,null,2).replaceAll('\n','\n  ')+';',
  '  assert.deepEqual(data.rows, expectedRows);',
  '  assert.deepEqual(data.register, expectedRegister);'
]
const patched=initialTest.replace(/(test\('LAB-06-A[^\n]*\n)/,s=>s+declarations.join('\n')+'\n').replace(anchor,
  ['    assert.deepEqual(checkpoint.rows, expectedRows.slice(0, n));',
   '    assert.deepEqual(checkpoint.register, expectedRegister.slice(0, n));',
   '    assert.equal(checkpoint.complete, n === 4);',anchor].join('\n'))
const diff=spawnSync('diff',['-u','-L','a/test/lab.test.mjs','-L','b/test/lab.test.mjs',testPath,'-'],{input:patched,encoding:'utf8'})
assert.equal(diff.status,1)
const focused=()=>spawnSync(process.execPath,['--test','--test-reporter=tap','--test-name-pattern=LAB-06-A','test/lab.test.mjs'],{cwd,encoding:'utf8'})
for(const [kind,from,to] of [
  ['feeSwap','return { ...old, memberId:',"return { ...old, feeYen: old.feeYen===1005?5000:old.feeYen===5000?1005:old.feeYen, memberId:"],
  ['wrongTenant','return { tenant: old.tenant, legacyId:',"return { tenant: old.tenant==='A'?'B':'A', legacyId:"]
]){
  assert.equal(original.split(from).length,2)
  writeFileSync(path,original.replace(from,to))
  try{
    const mutant=await load(kind)
    const a=mutant.migrate(data)
    const b=mutant.migrate(data,mutant.migrate(data,null,2))
    assert.deepEqual(a,b)
    assert.equal(a.rows.reduce((sum,r)=>sum+r.feeYen,0),15604)
    assert.throws(()=>check(a,4),assert.AssertionError)
    const result=focused()
    assert.equal(result.status,0,result.stderr+result.stdout.slice(0,180))
    assert.match(result.stdout,/^ok \d+ - LAB-06-A/m)
    assert.match(result.stdout,/^# pass 1$/m)
    writeFileSync(testPath,patched)
    const caught=focused()
    assert.equal(caught.status,1)
    assert.match(caught.stdout,/^not ok \d+ - LAB-06-A/m)
    assert.match(caught.stdout,/ERR_ASSERTION/)
    probes.push({kind,sum:15604,splitEqualsWhole:true,targetedTest:'missed',externalCheck:'detected',proposedTest:'detected'})
  }finally{writeFileSync(path,original);writeFileSync(testPath,initialTest)}
}
check((await load('restored')).migrate(data),4)
writeFileSync(testPath,patched)
assert.equal(focused().status,0)
writeFileSync(process.argv[2],diff.stdout)
console.log(JSON.stringify({digest,partitions,stages:partitions.flat().length,probes,restored:true,dbRuns:0},null,2))

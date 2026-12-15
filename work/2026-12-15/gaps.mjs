// Two negative controls for the test oracles. SQL is treated only as text.
import {mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
using temp=mkdtempDisposableSync(join(tmpdir(),'AI-SE-oracle-'))
const cwd=temp.path
const zip=resolve('g4/AI-SE-0.16.41-preview.zip')
const sha=createHash('sha256').update(readFileSync(zip)).digest('hex')
assert.equal(sha,'170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f')
execFileSync('unzip',['-q',zip,'-d',cwd])
const results={sha,source:'temporary mutation, no database'}
const run=(...args)=>execFileSync(process.execPath,args,{cwd,encoding:'utf8'})
const passes=(file,pattern)=>{
  const tap=run('--test','--test-reporter=tap','--test-name-pattern='+pattern,file)
  assert.match(tap,/^# pass 1$/m)
  return tap.split('\n').find(s=>s.startsWith('ok '))
}
const sqlCheck=s=>{
  const code=s.replace(/--[^\n]*/g,'')
  const positions=['LOCK TABLE','EXISTS (SELECT 1 FROM aise_lab.parity_issues)','RAISE EXCEPTION','UPDATE aise_lab.cutover'].map(token=>code.indexOf(token))
  assert.ok(positions.every((p,i)=>p>=0&&(!i||p>positions[i-1])))
}
for(const name of ['activate','recover']){
  const path=join(cwd,'lab/db/'+name+'.sql')
  const original=readFileSync(path,'utf8')
  sqlCheck(original)
  const removed=original.replace(/LOCK TABLE[^;]+;/,'')
  assert.notEqual(original,removed)
  writeFileSync(path,removed)
  const passed=passes('test/contracts.test.mjs','LAB-06')
  assert.throws(()=>sqlCheck(removed),assert.AssertionError)
  results[name]={removed:'LOCK TABLE',candidateTest:passed,additionalCheck:'rejected'}
  writeFileSync(path,original)
}
const file=join(cwd,'g2/children.mjs')
const original=readFileSync(file,'utf8')
for(const keep of ['creation','preflight']){
  const modified=original.replace("['creation','preflight']","['"+keep+"']")
  assert.notEqual(original,modified)
  writeFileSync(file,modified)
  const passed=passes('test/g4-integration.test.mjs','G4 会員')
  const children=JSON.parse(run('g2/children.mjs'))
  assert.deepEqual(children.filter(r=>r.id==='T30').map(r=>r.trial),[keep])
  writeFileSync(join(cwd,'children.json'),JSON.stringify(children))
  const check=fileURLToPath(new URL('members.mjs',import.meta.url))
  assert.throws(()=>execFileSync(process.execPath,[check,cwd,cwd],{stdio:'pipe'}),err=>err.status===1&&err.stderr.toString().includes('ERR_ASSERTION')&&err.stderr.toString().includes('T30/'))
  results['only-'+keep]={candidateTest:passed,additionalCheck:'rejected'}
}
console.log(JSON.stringify(results,null,2))

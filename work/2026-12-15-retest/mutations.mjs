import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {candidate,files} from './candidate.mjs'

using temp=mkdtempDisposableSync(join(tmpdir(),'ai-se-probes-'))
const cwd=temp.path
const {before,meta}=candidate(cwd)
const read=file=>readFileSync(join(cwd,file),'utf8')
const write=(file,bytes)=>writeFileSync(join(cwd,file),bytes)
const run=args=>spawnSync(process.execPath,['--test','--test-reporter=tap',...args],{cwd,encoding:'utf8',timeout:60000})
function healthy(){
  const r=run(files)
  assert.equal(r.status,0,r.stdout+r.stderr)
  assert.match(r.stdout,/^# pass 20$/m)
  return 20
}
const results=[]
const initial=healthy()
// For each negative control, use the same synthetic defect for the previous and revised test.
function probe(label,index,pattern,edits){
  const test=files[index], revised=read(test)
  const originals=new Map()
  for(const [path,find,replacement] of edits){
    const src=read(path)
    originals.set(path,src)
    const altered=src.replace(find,replacement)
    assert.notEqual(altered,src,label)
    write(path,altered)
  }
  const args=['--test-name-pattern='+pattern,test]
  write(test,before[test])
  const previous=run(args)
  const knownDetection=label.endsWith('no first exception')
  assert.equal(previous.status,knownDetection?1:0,label+' '+previous.stdout)
  assert.match(previous.stdout,knownDetection?/ERR_ASSERTION/:/^# pass 1$/m)
  write(test,revised)
  const now=run(args)
  assert.equal(now.status,1,label+' '+now.stdout)
  assert.match(now.stdout,/^# fail 1$/m)
  assert.match(now.stdout,/ERR_ASSERTION/)
  assert.match(now.stdout,new RegExp('^not ok [0-9]+ - '+pattern,'m'))
  results.push({label,test,previous:knownDetection?'detected':'missed',revised:'detected',error:'ERR_ASSERTION'})
  for(const [path,src] of originals)write(path,src)
}
for(const name of ['activate','recover']){
  const path='lab/db/'+name+'.sql'
  for(const [fault,find,replacement] of [
    ['no lock',/LOCK TABLE[^;]+;/,''],
    ['comment only',/LOCK TABLE[^;]+;/,'/* $& */'],
    ['incomplete lock','aise_lab.member_mapping, ',''],
    ['no first exception',/RAISE EXCEPTION [^;]+;/,'NULL;']
  ])probe(name+' '+fault,0,'LAB-06',[[path,find,replacement]])
}
const both="['creation','preflight']"
for(const phase of ['creation','preflight']){
  probe('T30 only '+phase,1,'G4 会員',[['g2/children.mjs',both,"['"+phase+"']"]])
}
for(const [name,edit] of [
  ['duplicate trial','reports.push(r)'],
  ['missing observation','r.children.pop()'],
  ['wrong result','r.children[1].actual.starts.push("A")'],
  ['false pass','r.children[1].pass=false'],
  ['wrong expected and actual','r.children[2].actual=r.children[2].expected=["A"]']
]){
  const output='console.log(JSON.stringify(reports,null,2))'
  probe('T30 '+name,1,'G4 会員',[['g2/children.mjs',output,
    "const r=reports.find(row=>row.trial==='creation'); "+edit+'\n'+output]])
}
probe('shared policy error',3,'A01 A07 項目',[
  ['src/policy.mjs','return {...out, conflicts,','out.commands.push("git diff"); return {...out, conflicts,']
])
probe('both evaluators reverse improvement and regression',2,'対応比較　発動',[
  ['src/pairs.mjs','wrongBoth,improved,regressed,unpaired,','wrongBoth,improved:regressed,regressed:improved,unpaired,'],
  ['src/factory.mjs','variant,regressed,improved,wrongBoth,metrics','variant,regressed:improved,improved:regressed,wrongBoth,metrics']
])
assert.equal(results.length,17)
console.log(JSON.stringify({patch:meta.patch,initial,results,restored:healthy()},null,2))

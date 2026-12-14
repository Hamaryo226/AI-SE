import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const root=import.meta.dirname
const read=k=>fs.readFileSync(join(root,k))
const sha=k=>createHash('sha256').update(read(k)).digest('hex')
const source=['../harbor/skills/ai-se-skill-factory/SKILL.md','../reassess/repair/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md']
const keys=['selected','wait','hold','excluded']
const inputs=['task/brief.md','task/exam.md','task/expected.json','task/oracle.mjs','task/rubric.md','second.mjs',
  'protocol.md','author-rubric.json','assignment.md','instruction.md','verify-task.mjs',...source].sort()
const run=k=>JSON.parse(execFileSync(process.execPath,[k],{cwd:root,timeout:10000,encoding:'utf8'}))
const hashes=()=>Object.fromEntries(inputs.map(k=>[k,sha(k)]))
export function validate(){
  const original=read('task/exam.md').toString().replace('| A | 4 |','| A | 5 |')
    .replace('時点の物流分野の採択済み行IDと E01 の扱い','時点での物流分野の状況')
    .replace('E18 に不足する情報とその判定','E18 に不足する情報')
  assert.equal(createHash('sha256').update(original).digest('hex'),'6760286b057485ca80c68e03b0107c93765dd35ba3585bcd609708a0ed6d0661')
  const expected=JSON.parse(read('task/expected.json'))
  assert.deepEqual(run('task/oracle.mjs'),expected)
  const rows=expected.cases.map(({basis,...row})=>row)
  assert.deepEqual(rows.map(r=>r.id),['A','B','C'])
  const ids=Array.from({length:24},(_,i)=>'E'+String(i+1).padStart(2,'0'))
  for(const row of rows){
    assert.deepEqual(Object.keys(row).sort(),['id',...keys].sort())
    assert.deepEqual(keys.flatMap(k=>row[k]).sort(),ids)
  }
  assert.deepEqual(run('second.mjs'),{cases:rows},'両実装の配列が不一致')
  return expected
}
export function verify(){
  const original=JSON.parse(read('frozen.json'))
  assert.deepEqual(original,hashes())
  const result=validate()
  assert.deepEqual(original,hashes())
  return result
}
if(import.meta.main){
  const args=process.argv.slice(2)
  assert.ok(!args.length||args.length===1&&args[0]==='--freeze')
  if(args.length){
    const inventory=hashes()
    assert.deepEqual(source.map(k=>inventory[k]),[
      'e0648c1b965fbd9d922311f09c994549d085d84f2c4c68762cfbb268bf34cf7e',
      '600497604a1a60ef0dba1a6b5dd59006afac02d926a9a84e4dbf96a9b0acd204'])
    validate()
    assert.deepEqual(inventory,hashes())
    fs.writeFileSync(join(root,'frozen.json'),JSON.stringify(inventory,null,2)+'\n',{flag:'wx'})
  }
  console.log({cases:verify().cases.length,inputs:inputs.length,sha256:sha('frozen.json')})
}

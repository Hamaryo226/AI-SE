import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dirname,join,relative,resolve} from 'node:path'
import {readFileSync,mkdtempDisposableSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {base,deploy} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {revise} from '../src/revision.mjs'

const list=read(join(base,'tools/sources.json')).concat('evidence/local.json')
const bytes=f=>readFileSync(join(base,f))
test('A08 配布内の相対参照が全て存在し、配布先でファイル名が衝突しない',()=>{
  assert.equal(new Set(list.map(k=>k.toLowerCase())).size,list.length)
  for(const file of list.filter(f=>f.endsWith('.md'))){
    for(const [,path] of bytes(file).toString().matchAll(/\]\(([^)]+)\)/g)){
      if(path.startsWith('https://'))continue
      const ref=relative(base,resolve(base,dirname(file),path.split('#')[0])).replaceAll('\\','/')
      assert.ok(list.includes(ref)||list.some(k=>k.startsWith(ref+'/')),file+' -> '+ref)
    }
  }
})
test('A09 第2改善候補は実測と対応し、3製品に未承認の変更を適用しない',t=>{
  const temp=mkdtempDisposableSync(join(tmpdir(),'審査 第2版-'))
  t.after(()=>temp.remove())
  const spec=read(join(base,'examples/impact-improvement-2.json'))
  const result=revise(spec,temp.path)
  const path='evidence/inspection-2/ai-se-impact.revision/'
  for(const file of list.filter(p=>p.startsWith(path))){
    assert.deepEqual(bytes(file),readFileSync(join(dirname(result.folder),file.slice(path.length))))
  }
  for(const failure of spec.failures)assert.ok(list.includes(failure.evidence))
  for(const attempt of ['recheck','retest']){
    const evaluation=bytes('evidence/'+attempt+'-evaluation.md').toString()
    for(const i of [1,2,3])assert.ok(evaluation.includes(digest(bytes('evidence/'+attempt+'-'+i+'.md'))))
  }
  for(const product of ['claude','copilot','codex']){
    const changes=deploy('install',temp.path,[product]).changes
    const entries=changes.filter(c=>c.path.endsWith('/ai-se-impact/SKILL.md'))
    assert.equal(entries.length,1)
    assert.equal(entries[0].to,result.baseHash)
    assert.notEqual(entries[0].to,result.sha256)
  }
})

// Exercise the public revision CLI on new, isolated artifacts. All paths and labels are local.
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {read,digest,parseJson} from '../summit/src/policy.mjs'
import {versionOf} from '../summit/src/skill-version.mjs'
import {skillFiles,bundleHash} from '../summit/src/skill-review.mjs'
import {base} from '../summit/src/distribution.mjs'

export function runLabel(name,candidate,expected){
  using area=fs.mkdtempDisposableSync(join(tmpdir(),'検証用 改訂-'))
  const root=fs.realpathSync(area.path)
  const files=skillFiles(join(base,'skills',name))
  const body=files.get('SKILL.md').toString(),previous=versionOf(body)
  const heading=body.split('\n')[5]
  assert.ok(previous&&heading.startsWith('# '))
  const edits=[{before:heading,after:heading+'（架空の照合）'}]
  if(previous!==candidate)edits.push({before:previous+' 審査候補',after:candidate+' 審査候補'})
  const request={...read(join(base,'examples/revision.json')),name,baseHash:digest(body),
    baseBundleHash:bundleHash(files),edits,reason:'合成例で改訂時の版表示を確認する。'}
  const path=join(root,'spec.json')
  fs.writeFileSync(path,JSON.stringify(request),{flag:'wx'})
  function run(command){
    const result=spawnSync(process.execPath,[join(base,'ai-se.mjs'),command,path,root],
      {cwd:root,encoding:'utf8',timeout:15000})
    assert.equal(result.status,0,result.error?.message||result.stderr)
    return parseJson(result.stdout)
  }
  const created=run('revise')
  const checked=run('verify-revision')
  const label={previous,candidate,needsNewLabel:expected,publicationApproved:false}
  assert.deepEqual(created.versionReview,label)
  assert.deepEqual(created.inspection,checked)
  assert.deepEqual(checked.versionReview,label)
  assert.equal(checked.publicationApproved,false)
  assert.equal(checked.staticChecksPassed,true)
  assert.equal(checked.bundles.previous,request.baseBundleHash)
  const after=skillFiles(join(root,name+'.revision',name))
  assert.equal(versionOf(after.get('SKILL.md').toString()),candidate)
  assert.equal(bundleHash(after),checked.bundles.candidate)
  assert.notEqual(checked.bundles.previous,checked.bundles.candidate)
  assert.deepEqual(skillFiles(join(base,'skills',name)),files)
  return {name,...label,bundles:checked.bundles}
}
export function labels(){
  const history=read(join(base,'src/reviewed-labels.json'))
  const rows=[]
  for(const [name,labels] of Object.entries(history)){
    const previous=versionOf(fs.readFileSync(join(base,'skills',name,'SKILL.md'),'utf8'))
    const reserved=new Set([...Object.keys(labels),previous])
    for(const candidate of reserved)rows.push(runLabel(name,candidate,true))
    assert.ok(!reserved.has('0.16.30'))
    rows.push(runLabel(name,'0.16.30',false))
  }
  const flagged=rows.filter(r=>r.needsNewLabel).length
  assert.equal(flagged,23)
  assert.equal(rows.length-flagged,15)
  return {flagged,unused:rows.length-flagged,rows}
}
if(import.meta.main)console.log(JSON.stringify(labels(),null,2))

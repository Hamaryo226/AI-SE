import assert from 'node:assert/strict'
import test from 'node:test'
import * as fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {base} from '../src/distribution.mjs'
import {read,digest} from '../src/policy.mjs'
import {revise,verifyRevision} from '../src/revision.mjs'
import {prepare} from '../src/evaluation.mjs'
import {score} from '../src/factory.mjs'
import {inspectSkill} from '../src/skill-review.mjs'

const sample=read(join(base,'examples/pagination.json'))
const original=join(base,'skills',sample.name)
const ref='references/paths.md'
function fixture(t){
  const dir=fs.mkdtempDisposableSync(join(tmpdir(),'帳票 改訂-'))
  t.after(()=>dir.remove())
  return fs.realpathSync(dir.path)
}

test('A09 参照手順だけを修正した改善案を公開コマンドで再計算し、本文の一致と同梱版の差を確認',t=>{
  const dir=fixture(t)
  const run=cmd=>spawnSync(process.execPath,[join(base,'ai-se.mjs'),cmd,join(base,'examples/pagination.json'),dir],{cwd:dir,encoding:'utf8'})
  const result=run('revise')
  assert.equal(result.status,0,result.stderr)
  const {folder,bundles,inspection}=JSON.parse(result.stdout)
  const before=inspectSkill(original)
  const v=run('verify-revision')
  assert.equal(v.status,0,v.stderr)
  assert.deepEqual(JSON.parse(v.stdout),inspection)
  assert.equal(inspection.sha256,before.sha256)
  assert.deepEqual(bundles,{previous:before.bundleHash,candidate:inspection.bundleHash})
  assert.notEqual(bundles.previous,bundles.candidate)
  assert.deepEqual(Object.keys(before.files).filter(k=>before.files[k]!==inspection.files[k]),[ref])
  assert.ok(fs.readFileSync(join(folder,ref),'utf8').includes(sample.edits[0].after))
  const patch=fs.readFileSync(join(folder,'../changes.diff'),'utf8')
  assert.ok(patch.startsWith('--- a/'+ref+'\n+++ b/'+ref+'\n'))
  fs.appendFileSync(join(folder,ref),'変更')
  assert.equal(run('verify-revision').status,1)
  assert.deepEqual(inspectSkill(original),before)
})

test('A09 変更できないファイルと別の版、不可視の証跡、YAMLで説明にならない値を出力前に拒否',t=>{
  const dir=fixture(t)
  const failure=sample.failures[0]
  const before=fs.readFileSync(join(original,'SKILL.md'),'utf8').split('\n')[2]
  for(const override of [
    {baseBundleHash:sample.baseHash},{baseBundleHash:undefined},{reason:'\u200b'},
    ...['observed','evidence'].map(k=>({failures:[{...failure,[k]:'\u200b'}]})),
    ...['assets/impact.csv','references/../SKILL.md','/references/paths.md','scripts/compare.mjs',
      'references/missing.md'].map(file=>({edits:[{...sample.edits[0],file}]})),
    ...['00123','null','true','yes','2026-12-14','"\\u200b"','[項目]'].map(value=>({
      edits:[{before,after:'description: '+value}]}))
  ])assert.throws(()=>revise({...sample,...override},dir))
  assert.deepEqual(fs.readdirSync(dir),[])
})

test('A09 改訂例と連動した全648枠で計画・設問・未観測を確認し、版の混在を拒否',t=>{
  const dir=fixture(t)
  const {folder,bundles}=revise(sample,dir)
  const key=read(join(folder,'../development.json'))
  const settings=read(join(base,'examples/conditions.json'))
  assert.throws(()=>prepare(key,settings,dir),/同梱資料/)
  Object.assign(settings.variants,bundles)
  assert.equal(key.cases.filter(c=>c.expected).length,10)
  const runs=new Set()
  for(const os of ['Windows','macOS'])for(const product of ['Claude Code CLI','Codex CLI','VS Code Copilot']){
    const {path,count}=prepare(key,{...settings,environment:'模擬 '+os+' '+product},dir)
    const plan=read(join(path,'private/plan.json'))
    const blank=read(join(path,'private/observations.json'))
    assert.equal(count,108)
    assert.equal(blank.length,count)
    assert.equal(fs.readdirSync(join(path,'prompts')).length,count)
    const scheduled=new Set()
    for(const [i,{run,id,variant,trial,version,promptHash}] of plan.assignments.entries()){
      const prompt=key.cases.find(c=>c.id===id).prompt
      assert.deepEqual(read(join(path,'prompts',run+'.json')),{run,prompt})
      assert.equal(promptHash,digest(prompt))
      assert.deepEqual(blank[i],{run,evidence:null,triggered:null,passed:null,violation:null,observedBundle:null})
      assert.ok([1,2,3].includes(trial)&&Object.hasOwn(settings.variants,variant))
      assert.equal(version,settings.variants[variant])
      scheduled.add(JSON.stringify([id,variant,trial]))
      runs.add(run)
    }
    assert.equal(scheduled.size,108)
    assert.throws(()=>score(key,blank))
  }
  assert.equal(runs.size,648)
})

test('A09 置換の混在、審査記録・参照・正解・差分の変更と想定外の資料を検出',t=>{
  const dir=fixture(t)
  const spec={...sample,edits:[...sample.edits,...read(join(base,'examples/revision.json')).edits]}
  const {folder,sha256}=revise(spec,dir)
  assert.notEqual(sha256,spec.baseHash)
  const review=join(folder,'..')
  assert.ok(verifyRevision(spec,dir).staticChecksPassed)
  for(const name of ['review.json','changes.diff','development.json',sample.name+'/assets/impact.csv',sample.name+'/SKILL.md']){
    const target=join(review,name)
    const old=fs.readFileSync(target)
    fs.appendFileSync(target,' ')
    assert.throws(()=>verifyRevision(spec,dir))
    fs.writeFileSync(target,old)
    assert.ok(verifyRevision(spec,dir).staticChecksPassed)
  }
  fs.writeFileSync(join(review,'unknown.txt'),'保留')
  assert.throws(()=>verifyRevision(spec,dir))
})

import {test} from 'node:test'
import {mkdtempSync,rmSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {base} from '../src/distribution.mjs'
import {prepare,collect} from '../src/evaluation.mjs'
import {read} from '../src/policy.mjs'
import {score} from '../src/factory.mjs'
import {skillReport,hookReport} from '../src/codex.mjs'

function temp(t) {
  const dir=mkdtempSync(join(tmpdir(),'評価 試験-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
const caseSpec=read(join(base,'examples/revision.json'))
const cases={skill:caseSpec.name,cases:caseSpec.examples}
const settings=read(join(base,'examples/conditions.json'))
function cli(...args){return spawnSync(process.execPath,[join(base,'ai-se.mjs'),...args],{encoding:'utf8'})}
test('A09 審査用の試験割当。正解を実施者に含めず3条件を各3回、未実施を採点しない',t=>{
  const dir=temp(t)
  const review=cli('revise',join(base,'examples/revision.json'),dir)
  assert.equal(review.status,0,review.stderr)
  assert.equal(JSON.parse(review.stdout).inspection.bundleHash,settings.variants.candidate)
  const key=join(dir,cases.skill+'.revision','development.json')
  const out=cli('prepare',key,join(base,'examples/conditions.json'),dir)
  assert.equal(out.status,0,out.stderr)
  const {path,count}=JSON.parse(out.stdout)
  assert.equal(count,18)
  for(const file of readdirSync(join(path,'prompts'))) {
    assert.deepEqual(Object.keys(read(join(path,'prompts',file))),['run','prompt'])
  }
  const plan=join(path,'private','plan.json')
  const blank=join(path,'private','observations.json')
  assert.equal(cli('score',key,plan,blank).status,1)
})
test('A09 前版の見逃しと候補版での新規失敗を証跡対で区別。模擬入力',t=>{
  const {path}=prepare(cases,settings,temp(t))
  const plan=read(join(path,'private','plan.json'))
  const observations=plan.assignments.map(({id,variant,trial,run})=>({
    run,evidence:run,triggered:variant==='previous'||(id==='P1'&&variant==='candidate'),
    passed:!(id==='P1'&&variant==='candidate'&&trial===3),violation:false
  })).reverse()
  const rows=collect(cases,plan,observations)
  const result=score(cases,rows)
  assert.equal(result.candidateTargetsMet,false)
  assert.equal(result.comparisons.find(c=>c.variant==='previous').improved.length,3)
  assert.equal(result.comparisons.find(c=>c.variant==='previous').regressed.length,1)
  assert.equal(result.comparisons.find(c=>c.variant==='none').improved.length,0)
  assert.throws(()=>collect(cases,plan,observations.slice(1)))
  const wrong=[...observations]
  wrong[1]=wrong[0]
  assert.throws(()=>collect(cases,plan,wrong))
  const mixed=rows.map(r=>r.variant==='candidate'?{...r,model:'different'}:r)
  assert.equal(score(cases,mixed).candidateTargetsMet,false)
})
test('A04 同名の別スキル、他のHook、重複定義は導入確認の根拠にならない',()=>{
  const skills=readdirSync(join(base,'skills')).map(name=>({
    name,enabled:true,path:join(base,'.agents/skills',name,'SKILL.md')
  }))
  assert.ok(skillReport(base,skills).complete)
  skills[0].path=join(base,'SKILL.md')
  assert.equal(skillReport(base,skills).complete,false)
  const hooks=['pre','post'].map(p=>({eventName:p+'ToolUse',sourcePath:join(base,'.codex/hooks.json'),
    command:'node .ai-se/runtime/hook.mjs codex '+p,enabled:true,trustStatus:'untrusted'}))
  assert.equal(hookReport(base,hooks).hookDefinitionsMatch,true)
  assert.equal(hookReport(base,[...hooks,hooks[0]]).hookDefinitionsMatch,false)
  hooks[0].command='node another-tool'
  assert.equal(hookReport(base,hooks).hookDefinitionsMatch,false)
})

test('A09 両ファイルから比較条件を消した場合、同一版の再利用、対照群の混入を拒否',t=>{
  const {path}=prepare(cases,settings,temp(t))
  const plan=read(join(path,'private','plan.json'))
  const observed=plan.assignments.map(({run})=>({run,evidence:run,triggered:false,passed:true,violation:false}))
  const shortened=plan.assignments.filter(a=>a.variant==='candidate')
  const ids=new Set(shortened.map(a=>a.run))
  assert.throws(()=>collect(cases,{...plan,assignments:shortened},observed.filter(o=>ids.has(o.run))),/欠落/)
  const rows=collect(cases,plan,observed)
  assert.throws(()=>score(cases,rows.map(r=>r.variant==='none'?{...r,triggered:true}:r)),/比較環境/)
  assert.throws(()=>score(cases,rows.map(r=>r.variant==='previous'?{...r,version:settings.variants.none}:r)),/版が重複/)
  const swapped=structuredClone(plan)
  swapped.assignments[0].version='wrong'
  assert.throws(()=>collect(cases,swapped,observed),/対象版/)
})

test('A09 新規生成した引用符付き説明を維持して本文を改善できる',async t=>{
  const {createCandidate}=await import('../src/factory.mjs')
  const {readFileSync}=await import('node:fs')
  const {edit}=await import('../src/revision.mjs')
  const sample=read(join(base,'examples/candidate.json'))
  const {folder}=createCandidate(sample,temp(t))
  const raw=readFileSync(join(folder,'SKILL.md'),'utf8')
  const result=edit(raw,sample.name,[{before:sample.inputs,after:'改善後の入力例'}])
  assert.equal(raw.split('\n')[2],result.body.split('\n')[2])
  assert.ok(result.body.includes('改善後の入力例'))
})
test('A04 審査用の別版は名称だけでなく説明と置き場所を照合する',()=>{
  const name='ai-se-reservation-audit'
  const visible={name,description:'現在の説明',enabled:true,path:join(base,'.agents/skills',name,'SKILL.md')}
  const expected={[name]:visible.description}
  assert.equal(skillReport(base,[visible],expected).complete,true)
  for(const changes of [{enabled:false},{description:'以前の説明'},{path:join(base,'SKILL.md')}])
    assert.equal(skillReport(base,[{...visible,...changes}],expected).complete,false)
  assert.equal(skillReport(base,[visible,visible],expected).complete,false)
})

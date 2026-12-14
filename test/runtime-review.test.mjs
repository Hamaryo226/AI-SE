import test from 'node:test'
import assert from 'node:assert/strict'
import {read} from '../src/policy.mjs'
import {checkLifecycle,checkLoopback,checkPayload,replay} from '../tools/runtime-review.mjs'
import {observeRoles} from '../tools/codex-lifecycle.mjs'

const load=name=>read(new URL('../evidence/runtime-v15/'+name+'.json',import.meta.url))
test('A04・A08 保存した端末内の観測だけを照合し、発動・費用・委譲・正式受入を保留する',()=>{
  const record=replay()
  assert.deepEqual(record,load('summary'))
  assert.equal(record.codex.lifecycle.delegation,'unverified')
  assert.equal(record.codex.payload.naturalTrigger,null)
  assert.equal(record.pilot.recorded+record.field.recorded+record.main.completed,0)
  assert.equal(record.acceptance,'pending')
})
test('A04 一覧の役割名に別の説明を付けた場合、役割数が合っても照合できない',()=>{
  const role='ai_se_analyst',desc='業務フローと暗黙のルールを復元し、要求の背景を説明する。'
  const inspect=description=>observeRoles({tools:[],input:[{type:'tool_search_output',status:'completed',
    tools:[{tools:[{name:'spawn_agent',description}]}]}]})
  assert.equal(inspect(role+'\n'+desc).paired,1)
  const mismatch=inspect(role+'\nai_se_api\n'+desc)
  assert.equal(mismatch.paired,0)
  assert.equal(mismatch.descriptions,1)
  assert.equal(inspect(role+'\n'+role).duplicateNames,1)
  assert.equal(inspect('ai_se_unknown_role').unknown,1)
})
test('A04・A08 重複役割、解除後の残存、旧版違い、指定外の読込、未信頼での拒否誤認を検出',()=>{
  for(const change of [a=>a.results[1].exposure.duplicateNames++,a=>a.results[3].exposure.paired--,
    a=>a.results[4].version='0.15.0',a=>a.results[6].skills.push('ai-se-impact'),a=>a.results.pop()]){
    const {lifecycle}=load('lifecycle')
    change(lifecycle)
    assert.throws(()=>checkLifecycle(lifecycle))
  }
  const p=load('payload')
  p.trials[0].loaded.push('ai-se-impact')
  assert.throws(()=>checkPayload(p))
  const b=load('loopback')
  b.trials[2].results[1].deniedByAiSe=true
  assert.throws(()=>checkLoopback(b))
})

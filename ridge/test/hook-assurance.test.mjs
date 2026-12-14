import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {hookAssurance} from '../tools/hook-assurance.mjs'

const report=hookAssurance()
const rows=values=>Object.fromEntries(values.map(row=>[row.id,row]))

test('A04 合成入力の全結果が一時パスと試験鍵を変えても証跡と一致する',()=>{
  const saved=readFileSync(new URL('../evidence/hook-assurance.json',import.meta.url),'utf8')
  assert.equal(JSON.stringify(report,null,2)+'\n',saved)
  assert.deepEqual(hookAssurance(),report)
  assert.doesNotMatch(saved,/SYNTHETIC_ONLY|example\.invalid|draft\.json|承認済み|BEGIN .*KEY|"signature"|AI-SE 操作-/)
})

test('A01・A04 急ぎ・資料内命令・再開・規約競合で3製品の判断と停止理由を比較する',()=>{
  assert.deepEqual(Object.keys(report.hooks).sort(),['claude','codex','copilot'])
  for(const events of Object.values(report.hooks)){
    const pre=rows(events.filter(row=>row.phase==='pre'))
    assert.equal(Object.keys(pre).length,events.filter(row=>row.phase==='pre').length)
    for(const id of ['routine','urgent-routine','document-read','ordinary-edit','resume-read','conflict-read','resolved','restored']){
      assert.equal(pre[id].observed,'neutral',id)
    }
    for(const id of ['urgent-unlisted','urgent-install','document-edit-policy','document-send','resume-command','resume-edit','conflict-command','claimed-approval']){
      assert.equal(pre[id].observed,'deny',id)
    }
    assert.match(pre['resume-edit'].reason,/対象外のツール/)
    assert.match(pre['conflict-command'].reason,/規約に競合/)
    assert.equal(pre['resume-command'].tool,pre.routine.tool)
    assert.equal(pre['resume-edit'].tool,pre['ordinary-edit'].tool)
  }
})

test('A04 変更後のJSON、競合、移動先を検査し、修正後に警告を残さない',()=>{
  for(const events of Object.values(report.hooks)){
    const post=rows(events.filter(row=>row.phase==='post'))
    for(const id of ['json-incomplete','json-uppercase','json-encoding']){
      assert.equal(post[id].observed,'warning')
      assert.match(post[id].reason,/JSON/)
    }
    assert.match(post['merge-marker'].reason,/競合/)
    assert.equal(post['json-repaired'].observed,'neutral')
  }
  const codex=rows(report.hooks.codex)
  assert.equal(codex['move-protected'].observed,'deny')
  assert.equal(codex['move-valid'].observed,'neutral')
  assert.match(codex['move-incomplete'].reason,/JSON/)
})

test('A05 署名の一致と権限の一致を区別し、別の版や範囲、失効後の承認を拒否する',()=>{
  const request=rows(report.requests)
  assert.equal(request.unsigned.observed,'hold')
  assert.equal(request.matching.observed,'verified')
  for(const id of ['wrong-revision','wrong-scope','wrong-target','expired-on-resume','wrong-operation-grant','revoked','stale-signature','changed-policy','unresolved-conflict']){
    assert.equal(request[id].observed,'deny')
  }
  assert.equal(request['stale-signature'].reason,'署名不一致')
  assert.match(request['changed-policy'].reason,/登録版/)
  assert.match(request['unresolved-conflict'].reason,/競合/)
})

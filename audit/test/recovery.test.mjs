import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {recovery} from '../recovery.mjs'

const target=resolve(process.env.AI_SE_TARGET??process.cwd())
function workspace(t){
  const temp=mkdtempDisposableSync(join(tmpdir(),'再現 監査-'))
  t.after(()=>temp.remove())
  return temp.path
}
test('A08 配布3方式を独立再試行し、異なる版への復帰・編集保全とロックが残る場合の診断を区別',async()=>{
  const r=await recovery(target)
  assert.equal(r.release,'0.15.0')
  assert.equal(r.priorZips,null)
  assert.equal(r.managed.fixture,'0.14.0')
  assert.equal(r.managed.oldFiles,123)
  assert.equal(r.managed.updatedSettings,3)
  assert.ok(r.managed.corruptedBackupHeld&&r.managed.rollbackRestored&&r.managed.resumed)
  assert.deepEqual(r.managed.lock,{doctorFilesMatch:true,noOpSucceeded:true,writeBlocked:true,operatorCheckRequired:true})
  for(const row of [r.managed,r.direct,r.fleet])assert.equal(row.originalRestored,true)
  assert.deepEqual(r.direct,{added:48,previousFiles:1,editHeld:true,originalRestored:true})
  assert.deepEqual(r.fleet,{targets:2,secondLockHeld:true,firstUnchanged:true,resumed:true,originalRestored:true})
  assert.equal(r.fieldVerified,false)
  assert.equal(r.humanAcceptance,'pending')
  assert.ok(!JSON.stringify(r).includes(target))
})
test('A08 配布元の台帳またはCLIが差し替わると、配布試験前に停止',async t=>{
  const dir=workspace(t)
  mkdirSync(join(dir,'evidence'))
  const key='evidence/local.json'
  const bytes=readFileSync(join(target,key))
  writeFileSync(join(dir,key),Buffer.concat([bytes,Buffer.from(' ')]))
  await assert.rejects(recovery(dir),/版不一致 evidence\/local\.json/)
  writeFileSync(join(dir,key),bytes)
  writeFileSync(join(dir,'ai-se.mjs'),'throw Error("未照合")')
  await assert.rejects(recovery(dir),/版不一致 ai-se\.mjs/)
})
test('A08 旧ZIPを指定した場合、固定版と異なる内容を旧版試験へ渡さない',async t=>{
  const folder=workspace(t)
  writeFileSync(join(folder,'AI-SE-0.1.0-preview.zip'),'任意の代替物')
  await assert.rejects(recovery(target,folder),/版不一致 AI-SE-0\.1\.0-preview\.zip/)
})

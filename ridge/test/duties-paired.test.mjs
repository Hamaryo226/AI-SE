import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {inspect} from '../duties/cli.mjs'
import {base} from '../src/distribution.mjs'
import {digest} from '../src/policy.mjs'

const folder=join(base,'relay/examples')
const story=join(base,'examples/story')
const examples=join(base,'duties/examples')
const checkpoint=[story,join(story,'history.json'),join(folder,'checkpoint.json'),'9e8b2abc92ce5c2369c7a5cf794f80d78c7c7255c9a6e3a456b25d1242e1f0d6']
const read='30cfe0da27aecf64c402d3514764bc34cc55637156fe91e2015b61670026aab7'
const change='db6ea3c2be6251d379b2b267719dcb782f2538ef54d4930008d4565a0587be0c'
const original='c8f53b80fe5235fb1fe1c4e4cdced82ffd5cbfeda7ccef3e16af4f6c081e91f0'
const check=(key,pin)=>['check',...checkpoint,join(examples,'spec.json'),join(examples,key+'.json'),pin]
const preflight=(path=join(folder,'observed'),pin=original)=>['preflight',...checkpoint,join(folder,'spec.json'),
  join(examples,'paired.json'),'ac3cc12daeef78620e5bb7b5893960fab8ee7d184cf701cb4aec9aa98dc8a541',path,pin]
function call(args,status){
  const p=spawnSync(process.execPath,[join(base,'duties/cli.mjs'),...args],{encoding:'utf8',timeout:20000})
  assert.equal(p.status,{consistent:0,hold:2,invalid:1}[status],p.stdout)
  assert.equal(p.stderr,'')
  const record=JSON.parse(p.stdout)
  assert.deepEqual(record,inspect(args))
  assert.equal(record.status,status)
  for(const flag of ['approvalTransferred','executionAllowed','publicationApproved','deliveryVerified','startNextSprint'])assert.equal(record[flag],false)
  assert.equal(record.humanAcceptance,'pending')
  return record
}
test('分析担当が自分の対象を参照、変更、参照に戻す。判定は一致、保留、一致の順',()=>{
  const normal=call(check('read',read),'consistent')
  const held=call(check('change',change),'hold')
  assert.deepEqual(held.issues,[{row:3,code:'OPERATION_OUTSIDE_ROLE'}])
  assert.deepEqual(call(check('read',read),'consistent'),normal)
  assert.equal(call(check('change',read),'invalid').code,'PLAN')
})
test('元の3草案を照合しても内容確認・未完の試験は未達のまま',()=>{
  assert.equal(digest(fs.readFileSync(join(folder,'plan.json'))),original)
  assert.deepEqual(call(preflight(),'consistent').drafts,{packets:3,findings:0,unchanged:true,outstanding:2,contentVerified:false})
  assert.equal(call(preflight(undefined,'0'.repeat(64)),'hold').issues[0].code,'DRAFT_CHANGED')
  call(preflight().slice(0,-1),'invalid')
  call(preflight(undefined,'invalid'),'invalid')
})
test('担当操作を先に点検し、権限を越えた分担では草案の検査に進まない',()=>{
  const [,...args]=check('change',change)
  const result=call(['preflight',...args,join(folder,'missing'),original],'hold')
  assert.ok(!Object.hasOwn(result,'drafts'))
})
test('別の草案の差し替え、再確認欄の欠落、復元、余分な資料を区別',()=>{
  using tmp=fs.mkdtempDisposableSync(join(tmpdir(),'役割 照合-'))
  const target=join(tmp.path,'確認')
  fs.cpSync(join(folder,'observed'),target,{recursive:true})
  const args=preflight(target)
  const before=call(args,'consistent')
  const change=(name,mutate)=>{
    const file=join(target,name+'.json')
    const raw=fs.readFileSync(file)
    const row=JSON.parse(raw)
    mutate(row)
    fs.writeFileSync(file,JSON.stringify(row))
    const result=call(args,'hold')
    assert.ok(!JSON.stringify(result).includes('試験用の秘密文字'))
    fs.writeFileSync(file,raw)
    return result
  }
  const replaced=change('backend--qa',p=>p.sections.risk='試験用の秘密文字')
  assert.equal(replaced.issues[0].code,'DRAFT_CHANGED')
  const missing=change('qa--human-acceptance',p=>p.basis.outstanding[0].step=null)
  assert.equal(missing.issues[0].code,'DRAFT_FINDINGS')
  assert.ok(missing.drafts.findings>0)
  assert.deepEqual(call(args,'consistent'),before)
  fs.writeFileSync(join(target,'extra.json'),'{}')
  assert.equal(call(args,'invalid').code,'DRAFTS')
})

test('既存差分に未登場の文書変更担当がQAを兼ねると保留し、別担当に戻すと通る',()=>{
  using area=fs.mkdtempDisposableSync(join(tmpdir(),'独立性-'))
  const save=(name,data)=>{
    const raw=JSON.stringify(data)
    const path=join(area.path,name)
    fs.writeFileSync(path,raw)
    return [path,digest(raw)]
  }
  const spec=JSON.parse(fs.readFileSync(join(folder,'spec.json')))
  spec.actors.writer='doc-1'
  spec.actors['delivery-check']='delivery-2'
  spec.senders.push('writer')
  const run=(qa,status)=>{
    spec.actors.qa=qa
    const [file,specSha256]=save('spec.json',spec)
    const plan=save('plan.json',{format:'ai-se/duties/v1',specSha256,assignments:[
      {role:'backend',actor:'dev-1',item:'DISPLAY',operation:'implement'},
      {role:'qa',actor:qa,item:'PRINT',operation:'read'},
      {role:'writer',actor:'doc-1',item:'PRINT',operation:'edit-copy'}
    ]})
    return call(['check',...checkpoint,file,...plan],status)
  }
  const before=run('qa-2','consistent')
  assert.deepEqual(run('doc-1','hold').issues,[{row:3,code:'INDEPENDENCE_CONFLICT'}])
  assert.deepEqual(run('qa-2','consistent'),before)
})

test('QAの受入草案がない経路でも、履歴の未完試験と独立再確認の2件を表示する',async()=>{
  const {review}=await import('../relay/review.mjs')
  using tmp=fs.mkdtempDisposableSync(join(tmpdir(),'受入稿なし-'))
  const drafts=join(tmp.path,'drafts')
  fs.mkdirSync(drafts)
  const spec=JSON.parse(fs.readFileSync(join(folder,'spec.json')))
  spec.senders=['backend']
  delete spec.actors['human-acceptance']
  const file=join(tmp.path,'spec.json'),plan=join(tmp.path,'plan.json')
  fs.writeFileSync(file,JSON.stringify(spec))
  const args=[...checkpoint,file]
  const {packets}=review('template',...args)
  for(const [name,packet] of Object.entries(packets)){
    packet.sections=JSON.parse(fs.readFileSync(join(folder,'observed',name))).sections
    fs.writeFileSync(join(drafts,name),JSON.stringify(packet))
  }
  const pin=digest(JSON.stringify(review('record',...args,drafts),null,2)+'\n')
  const proposal=JSON.parse(fs.readFileSync(join(examples,'paired.json')))
  proposal.specSha256=digest(fs.readFileSync(file))
  proposal.assignments.pop()
  fs.writeFileSync(plan,JSON.stringify(proposal))
  const report=call(['preflight',...args,plan,digest(fs.readFileSync(plan)),drafts,pin],'consistent')
  assert.equal(report.drafts.packets,2)
  assert.equal(report.drafts.outstanding,2)
  assert.equal(review('preflight',...args,drafts).outstanding,2)
})
test('草案から未完試験を削除しても履歴の残件数を減らさない',()=>{
  using tmp=fs.mkdtempDisposableSync(join(tmpdir(),'受付不足-'))
  fs.cpSync(join(folder,'observed'),tmp.path,{recursive:true})
  const file=join(tmp.path,'qa--human-acceptance.json')
  const packet=JSON.parse(fs.readFileSync(file))
  packet.basis.outstanding=[]
  fs.writeFileSync(file,JSON.stringify(packet))
  assert.equal(call(preflight(tmp.path),'hold').drafts.outstanding,2)
})

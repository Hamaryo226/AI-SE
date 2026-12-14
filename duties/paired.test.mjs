import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {inspect} from './cli.mjs'
import {base} from '../summit/src/distribution.mjs'
import {digest} from '../summit/src/policy.mjs'

const folder=join(base,'relay/examples')
const story=join(base,'examples/story')
const examples=join(import.meta.dirname,'examples')
const checkpoint=[story,join(story,'history.json'),join(folder,'checkpoint.json'),'9e03eb86a21deb7a9e0e1acf1af2b06c7299b2d384a2a0c03f940f341abbccdc']
const read='be9412417e6ddeeb90acf1cdf4617053826e9e4c0431ad9cf29539629859a735'
const change='dea18156bfe68c4194ecab80156e5a9a1cc9957881b58c242c87d35bc439d3f6'
const original='40c1efb996697126fcf028e80f15588550f4a9d9dd9775ffdce4ecec0e5d8e49'
const check=(key,pin)=>['check',...checkpoint,join(examples,'spec.json'),join(examples,key+'.json'),pin]
const preflight=(path=join(folder,'observed'),pin=original)=>['preflight',...checkpoint,join(folder,'spec.json'),
  join(examples,'paired.json'),'9b4a71df2f3b67b96b8023c06f5d7e8b6e9799cb00f03f5fc123fb1893f25153',path,pin]
function call(args,status){
  const p=spawnSync(process.execPath,[join(import.meta.dirname,'cli.mjs'),...args],{encoding:'utf8',timeout:20000})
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

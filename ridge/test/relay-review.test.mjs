import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {review} from '../relay/review.mjs'
import {routes} from '../relay/routes.mjs'
import {read,digest} from '../src/policy.mjs'
import {checkpoint} from '../src/continuity.mjs'
import {base} from '../src/distribution.mjs'

const root=join(import.meta.dirname,'../relay')
const examples=join(root,'examples')
const pin=path=>digest(fs.readFileSync(path))
const expectedPlan='c8f53b80fe5235fb1fe1c4e4cdced82ffd5cbfeda7ccef3e16af4f6c081e91f0'
const write=(path,data)=>fs.writeFileSync(path,JSON.stringify(data,null,2)+'\n')
const edit=(file,fn)=>{const value=read(file);fn(value);write(file,value)}
function fixture(t){
  const tmp=fs.mkdtempDisposableSync(join(tmpdir(),'資料 交代-'))
  t.after(()=>tmp.remove())
  const dir=join(tmp.path,'案件'),folder=join(tmp.path,'入力')
  fs.cpSync(join(base,'examples/story'),dir,{recursive:true})
  fs.cpSync(examples,tmp.path,{recursive:true})
  fs.cpSync(join(examples,'observed'),folder,{recursive:true})
  const checkpoint=join(tmp.path,'checkpoint.json'),spec=join(tmp.path,'spec.json')
  const plan=join(tmp.path,'plan.json'),now=join(folder,'current.json')
  const args=[dir,join(dir,'history.json'),checkpoint]
  const record=()=>review('record',...args,pin(checkpoint),spec,folder)
  const inspect=()=>review('inspect',...args,expectedPlan,plan,folder)
  const cli=(...a)=>spawnSync(process.execPath,[join(root,'run.mjs'),...a],{encoding:'utf8',cwd:tmp.path})
  const check=()=>cli('inspect',...args,expectedPlan,plan,folder)
  return {dir,folder,spec,checkpoint,plan,now,args,record,inspect,cli,check}
}

test('v0.16.35の要約から3通を再生成し、配布例と計画の指紋を照合する',()=>{
  using area=fs.mkdtempDisposableSync(join(tmpdir(),'relay-rebuild-'))
  const dir=join(base,'examples/story'),history=join(dir,'history.json')
  const memo=join(area.path,'checkpoint.json'),spec=join(area.path,'spec.json')
  const folder=join(area.path,'observed'),plan=join(area.path,'plan.json')
  fs.mkdirSync(folder)
  const {sha256}=checkpoint(dir,history,memo)
  assert.equal(sha256,'9e8b2abc92ce5c2369c7a5cf794f80d78c7c7255c9a6e3a456b25d1242e1f0d6')
  assert.equal(sha256,pin(join(examples,'checkpoint.json')))
  write(spec,{...read(join(examples,'spec.json')),checkpoint:sha256})
  assert.equal(pin(spec),'4a08f8f33f226c0dbcd566a02a553679d65161e2670ef9bc99fd632ddcac6fb7')
  assert.equal(pin(spec),pin(join(examples,'spec.json')))
  const args=[dir,history,memo,sha256,spec]
  const {packets,current}=review('template',...args)
  assert.equal(current.context.specHash,digest(JSON.stringify(read(spec))))
  for(const [key,packet] of Object.entries(packets)){
    const source=join(examples,'observed',key),sample=read(source)
    packet.sections=sample.sections
    if(packet.basis){
      packet.basis.comparisons=sample.basis.comparisons
      for(const row of packet.basis.outstanding)
        row.step=sample.basis.outstanding.find(item=>item.test===row.test).step
    }
    write(join(folder,key),packet)
    assert.equal(pin(join(folder,key)),pin(source))
  }
  const check=review('preflight',...args,folder)
  assert.deepEqual(check.findings,[])
  assert.equal(check.proposedPlanHash,expectedPlan)
  write(plan,review('record',...args,folder))
  assert.equal(pin(plan),expectedPlan)
  const source=join(examples,'observed/current.json')
  write(join(folder,'current.json'),{...current,items:read(source).items})
  assert.equal(pin(join(folder,'current.json')),pin(source))
  const result=review('inspect',dir,history,memo,expectedPlan,plan,folder)
  assert.deepEqual(result,read(join(examples,'report.json')))
  for(const priorPlan of [
    '3abcfd3fd2ef08a7a456fd59d582be4428a44348fda95ca7302a1e47149cf813',
    '40c1efb996697126fcf028e80f15588550f4a9d9dd9775ffdce4ecec0e5d8e49'
  ])assert.throws(()=>review('inspect',dir,history,memo,priorPlan,plan,folder),/計画の指紋不一致/)
})

test('訂正3版の再構成、元の署名待ち、再検証・テスト担当の未決を維持する',t=>{
  const f=fixture(t)
  assert.equal(pin(f.plan),expectedPlan)
  assert.deepEqual(f.record(),read(f.plan))
  const result=f.inspect()
  assert.deepEqual(result,read(join(examples,'report.json')))
  assert.deepEqual(result.inspect,['TERMS'])
  assert.deepEqual(result.hold.map(r=>r.id),['DISPLAY','PRINT'])
  assert.equal(result.attention.testOwnersUnknown,5)
  assert.equal(result.attention.unverified,1)
  assert.equal(result.attention.unrechecked,1)
  assert.equal(result.attention.independentReview,'pending')
  assert.equal(result.attention.unresolved,2)
  assert.equal(result.attention.corrections,2)
  assert.deepEqual(result.attention.failedOrFlaggedByVersion,[2,0,1])
  assert.equal(result.executionAllowed,false)
  assert.equal(result.deliveryVerified,false)
  assert.equal(result.approvalTransferred,false)
  assert.equal(result.humanAcceptance,'pending')
  assert.equal(result.startNextSprint,false)
  const run=f.check()
  assert.equal(run.status,2)
  assert.deepEqual(JSON.parse(run.stdout),result)
  assert.equal(run.stderr,'')
  edit(f.now,c=>c.items.pop())
  assert.deepEqual(f.inspect().inspect,['DISPLAY','PRINT','TERMS'])
  assert.equal(f.check().status,2,'競合がなくなっても未検証・独立審査の代行はしない')
})

test('保管した計画そのもの、要約、案件、現行規約、証跡、対象差分の更新を拒否',t=>{
  const f=fixture(t)
  for(const path of [f.plan,f.checkpoint,join(f.dir,'tests-5.json'),join(f.dir,'src/member.mjs'),join(f.dir,'v5.diff')]){
    const saved=fs.readFileSync(path)
    fs.appendFileSync(path,' ')
    assert.throws(f.inspect)
    fs.writeFileSync(path,saved)
    assert.equal(f.inspect().packetCount,3)
  }
  const policies=join(f.dir,'.ai-se/policies')
  fs.mkdirSync(policies,{recursive:true})
  write(join(policies,'project.json'),{parallel:'off'})
  assert.throws(f.inspect)
  write(join(policies,'organization.json'),{parallel:'off'})
  write(join(policies,'project.json'),{parallel:'active'})
  assert.throws(f.inspect,/規約競合/)
})

test('欠落・余分な宛先・承認を示す追記・受け手の交換・評価の混入を記録前に停止',t=>{
  const f=fixture(t)
  const reviewer=join(f.folder,'backend--reviewer.json'),qa=join(f.folder,'backend--qa.json')
  const original=read(reviewer)
  for(const change of [
    p=>p.approved=true,p=>p.author='dev-2',p=>p.to='qa',p=>p.recipient='quality-1',
    p=>p.context.release='0.16.25',p=>p.context.specHash='7aca8240f1159e6bedcf9abfe386e863dddbc3bef2793b43a307953e0141ac72',
    p=>p.context.release='0.16.29',p=>p.context.specHash='c9d7a0d58f91771a3f66f54262dcedd1ed143c81668fa7759ab883675233435c',
    p=>p.context.head='0'.repeat(64),p=>p.sections.change='',p=>delete p.sections.risk,
    p=>p.sections.result='合格',p=>p.sections.assumed='承認済み'
  ]){
    edit(reviewer,change)
    assert.throws(f.record)
    write(reviewer,original)
  }
  fs.copyFileSync(qa,reviewer)
  assert.throws(f.record)
  fs.unlinkSync(reviewer)
  assert.throws(f.record)
  write(reviewer,original)
  fs.copyFileSync(qa,join(f.folder,'architect--database.json'))
  assert.throws(f.record)
})

test('内容変更と同内容の別版を再記録せず、検査結果と標準エラーに原文を出さない',t=>{
  const f=fixture(t),file=join(f.folder,'backend--qa.json')
  const before=fs.readFileSync(file)
  fs.appendFileSync(file,'\r\n')
  assert.throws(f.inspect)
  fs.writeFileSync(file,before)
  edit(file,p=>p.sections.result='PRIVATE-FIXTURE-ONLY')
  for(const invalid of [false,true]){
    if(invalid)fs.appendFileSync(file,'PRIVATE-FIXTURE-ONLY')
    const run=f.check()
    assert.equal(run.status,1)
    assert.equal(run.stdout,'')
    assert.doesNotMatch(run.stderr,/PRIVATE-FIXTURE|backend--qa/)
  }
})

test('版の欠落、旧規約、重複キー、別担当から来た現況を拒否し、計画外の項目は確認範囲に含めない',t=>{
  const f=fixture(t),old=read(f.now)
  for(const change of [
    c=>delete c.context.release,c=>c.context.policyHash='0'.repeat(64),
    c=>c.actors.qa='quality-2',c=>c.context.scopeHash='1'.repeat(64),
    c=>c.context.revision='f'.repeat(64),c=>c.startNextSprint=true
  ]){
    edit(f.now,change)
    assert.throws(f.inspect)
    write(f.now,old)
  }
  fs.writeFileSync(f.now,JSON.stringify(old).replace('"actors":','"actors":{},"actors":'))
  assert.throws(f.inspect)
  write(f.now,{...old,items:[...old.items,{id:'EXTRA'}]})
  assert.ok(f.inspect().hold.some(r=>r.id==='EXTRA'))
})

test('計画段階の依存欠落・循環・別要約・所有者偽装と実装担当の独立確認を拒否',t=>{
  const f=fixture(t),original=read(f.spec)
  for(const change of [
    s=>s.items[2].needs=['EXTRA'],s=>s.items[0].needs=['PRINT'],s=>s.items[0].owner='wrong',
    s=>s.checkpoint='0'.repeat(64),s=>s.sources=[],s=>s.sources=['PRINT'],
    s=>s.items[0].patch=null,s=>s.items[0].base='a'.repeat(64),
    s=>{s.actors.backend='another-dev';s.actors.reviewer='dev-1'}
  ]){
    edit(f.spec,change)
    assert.throws(f.record)
    write(f.spec,original)
  }
})

test('全24役割を接続し41草案を実際に読込、設計未承認3件と変更不可を保持',t=>{
  const f=fixture(t)
  const senders=Object.keys(routes)
  const everyone=[...new Set([...senders,...Object.values(routes).flatMap(Object.keys)])]
  const actors=Object.fromEntries(everyone.map((k,i)=>[k,'actor-'+i]))
  actors.backend='dev-1'
  edit(f.spec,s=>Object.assign(s,{senders,actors}))
  const template=review('template',...f.args,pin(f.checkpoint),f.spec)
  assert.equal(Object.keys(template.packets).length,41)
  assert.deepEqual(template.withheld.map(x=>x.to),['database','api','infrastructure'])
  assert.ok(template.current.items.every(i=>i.outcome==='unknown'))
  for(const [file,packet] of Object.entries(template.packets)){
    for(const key of Object.keys(packet.sections))packet.sections[key]='模擬資料 '+key
    if(packet.basis){
      packet.sections=read(join(examples,'observed',file)).sections
      for(const item of packet.basis.outstanding)item.step=item.recheckRequired?'異常な桁数の表示を独立再確認':'帳票の折返しと表示桁数を実機で確認'
    }
    write(join(f.folder,file),packet)
  }
  write(f.now,template.current)
  write(f.plan,f.record())
  const report=review('inspect',...f.args,pin(f.plan),f.plan,f.folder)
  assert.equal(report.packetCount,41)
  assert.equal(report.withheld.length,3)
  assert.deepEqual(report.inspect,[])
  assert.equal(report.executionAllowed,false)
})

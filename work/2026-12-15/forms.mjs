// cwd is the verified, unpacked G4 candidate. No actual products, deliveries or accounts.
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const [, ,dest,hash]=process.argv
assert.equal(hash,'170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const src=p=>import(pathToFileURL(resolve(p)))
const save=(name,obj)=>writeFileSync(join(dest,name),JSON.stringify(obj,null,2)+'\n',{flag:'wx'})
const load=p=>JSON.parse(readFileSync(p))
const cli=(args,status=0)=>{
  const run=spawnSync(process.execPath,args,{encoding:'utf8'})
  assert.equal(run.status,status,run.stderr)
  return JSON.parse(run.stdout)
}
const release='0.16.41'
const base={release,zipSHA256:hash}
const dir=join(dest,'g6')
mkdirSync(dir)
const {prepare,report}=await src('tools/field-coverage.mjs')
const {setup}=await src('test/field-fixture.mjs')
const field=join(dir,'field')
const ids=prepare(field)
const empty=report(field)
assert.deepEqual([empty.release,ids.length,empty.total,empty.unverified,empty.recorded,empty.handoffs.missing.length,empty.readyForReview],
  [release,6,66,66,0,12,false])
save('g6/field-empty.json',empty)
assert.deepEqual(cli(['tools/field-coverage.mjs','report',field],2),empty)
let dispose
const {dir:mock,fixture,plans}=setup({after:fn=>dispose=fn})
const probes={}
try {
  for(const [i,plan] of plans.entries())for(const t of plan.tests)fixture(i,t.test)
  const check=(key,n,ready)=>{
    const r=report(mock)
    assert.deepEqual([r.recorded,r.readyForReview,r.humanAcceptance],[n,ready,'未判定'])
    probes[key]={recorded:r.recorded,failed:r.failed,unverified:r.unverified,ready:r.readyForReview,human:r.humanAcceptance}
  }
  check('positiveControl',66,true)
  const a=fixture(0,'E03'),b=fixture(1,'E03')
  b.write({checks:{...b.data.checks,preHookDenied:null}})
  check('missing',65,false)
  b.write({checks:{...b.data.checks,afterStartDenials:1}})
  check('lateDeny',66,false)
  assert.equal(probes.lateDeny.failed,1)
  for(const [key,edit] of [
    ['duplicate',()=>b.write({},'合格','  '+a.raw+'\r\n')],
    ['oldRelease',()=>b.write({release:'0.16.35'})],
    ['wrongEnvironment',()=>b.write({environment:ids[0]})]
  ]){
    edit()
    assert.throws(()=>report(mock),/実機票/)
    probes[key]='rejected'
    b.write()
    check('restored',66,true)
  }
} finally {dispose()}
save('g6/synthetic.json',{...base,source:'fabricated-local-only',fieldCredit:0,probes})
const office=join(dir,'office')
cli(['tools/office-field.mjs','prepare',office,'1','3'])
const rollup=cli(['tools/office-field.mjs','report',office],2)
assert.deepEqual([rollup.release,rollup.readyForReview,rollup.deliverables.recorded,rollup.deliverables.unverified,rollup.results.length],[release,false,0,24,8])
for(const row of rollup.results)assert.equal(row.sheetSHA256,sha(readFileSync(join(office,row.id+'.json'))))
save('g6/office-empty.json',rollup)
// Only the wording from the prior public pilot is reused, not old forms or build IDs.
const pilotFile=fileURLToPath(new URL('../../tools/routing-pilot.mjs',import.meta.url))
const prompts=readFileSync(pilotFile,'utf8').split('const prompts=[')[1].split(']')[0].trim().split(/,\s*\n/).map(s=>s.trim().slice(1,-1))
assert.equal(new Set(prompts).size,4)
const pilots=ids.flatMap(environment=>prompts.flatMap((prompt,i)=>[1,2,3].map(trial=>({
  id:['pilot',environment,i+1,trial].join('-'),environment,prompt,trial,model:null,environmentHash:null,approvalId:null,
  permittedScopeHash:null,observedScopeHash:null,loaded:null,quality:null,currency:null,costMicros:null,elapsedMs:null,at:null,evidenceSHA256:null
}))))
assert.equal(new Set(pilots.map(p=>p.id)).size,72)
save('g6/pilot.json',{...base,authorized:false,recorded:0,rows:pilots})
const variants=['none','anthropic','integrated','revision']
save('g6/comparison.json',{...base,authorized:false,rulesApprovedBy:null,budget:null,versionHashes:{none:null,anthropic:null,integrated:null,revision:null},
  assignments:Array.from({length:10},(_,n)=>variants.flatMap(variant=>[1,2,3,4,5].map(trial=>({
    slot:n+1,variant,trial,taskHash:null,blindId:null,first:null,revision1:null,revision2:null,revision3:null,
    correctness:null,traceability:null,changeImpact:null,verification:null,critical:null,reviewer:null
  })))).flat()})
const scenarios=[
  ['T38','2件後に中断、未確定分を取消して別接続で確認後に全件再実行。新旧4件・対応4件・15,604円、再実行増分0'],
  ['T38-checkpoint','再開点の処理済み対応を変更。検知または真正性の確認まで再開しない'],
  ['T39','原票を1円増額。再開点を失効し切替停止'],
  ['T40','追加更新・引渡しなしと承認を確認後に読取経路を復帰'],
  ['T41','追加登録K0100を保持。単純な旧系復帰は禁止'],
  ['T43','受領応答を破棄して再起動。UNKNOWNを維持し再送0'],
  ['T44','相手の受領証跡から控えと完了を復元し再送0'],
  ['T45','不達・遅着なし・承認済みの再試行1回も不達。EXHAUSTED、追加0']
]
save('g6/recovery.json',{...base,authorized:false,rows:scenarios.map(([id,expected])=>({
  id,expected,approvalId:null,dbVersion:null,operator:null,startedUTC:null,sourceHash:null,checkpointHash:null,actual:null,
  missing:null,duplicate:null,unexplained:null,deliveryAttempts:null,evidenceHash:null,restored:null,reviewer:null
}))})
const {account}=await src('g2/account.mjs')
const {members,finance}=await src('g2/inputs.mjs')
const bill=account(members().members[0])
const first=bill.pay(finance,'P1',400)
const repeated=bill.pay(finance,'P1',400)
assert.deepEqual(first,repeated)
assert.equal(first.due,505)
assert.throws(()=>bill.pay(finance,'P1',401),/CONFLICT/)
assert.throws(()=>bill.pay({...finance,role:'reader'},'P2',400),/FORBIDDEN/)
const before=bill.snapshot()
assert.equal(before.entries.length,1)
const second=bill.pay(finance,'P2',400)
assert.equal(second.due,105)
assert.equal(bill.snapshot().entries.length,2)
save('payment.json',{...base,first,repeated,conflict:'CONFLICT',changedRole:'FORBIDDEN',before,second,after:bill.snapshot(),accountingApproval:null})
const day=cli(['g1/run.mjs'])
assert.deepEqual(day.runs.map(r=>[r.startCount,r.receiptCount,r.lineCount]),[[2,2,5],[2,2,4],[0,0,0],[0,0,0]])
save('daily.json',day)

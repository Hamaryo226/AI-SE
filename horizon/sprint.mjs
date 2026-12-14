// The only legacy modules copied are test drivers. Every relative dependency,
// including the IPC migration worker and the lab fixtures, resolves in summit.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {cpSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual as same} from 'node:util'
import {base,release} from '../summit/src/distribution.mjs'
import {digest,read} from '../summit/src/policy.mjs'
import {checkpoint,compact,resume} from '../summit/src/continuity.mjs'
import {replay as storyReplay} from '../summit/tools/story-replay.mjs'
import {advance} from '../summit/src/migration-recovery.mjs'
import {fixture,migrate,NumberMap,nextId,legacyRecord,partnerRecord,Renewals,issue,settle,
  cancel,ImportLedger,reconcile,screen,nightly,rollback} from '../summit/lab/model.mjs'

const drivers={
  'src/sprint-assurance.mjs':'9ea217d21a049aaff27e951480f7882d64b16c9d3b566f0a68532c1f78690889',
  'tools/continuity.mjs':'bddc751bd98dfa33f57e70f442a018406daa6d64224272b83556159441478873',
  'tools/parallel-work.mjs':'81265a6436d16b0793a385e72030b6d137826fc23637a838ad204c53afc16fc0',
  'tools/parallel-worker.mjs':'64d3278c2286a120f0970d6b35fd27b05c61713431d5ff1315d31f1c0ab3acd4',
  'tools/migration-recovery.mjs':'09699371ab4a468458642f1b1556bede78993fb1108b41aef573c565d5e5febe'
}
const terms=[['既存の短い修正','小さな変更で済むなら重複追加を避ける'],['復旧方法','復帰確認の試験']]
function stage(dir){
  assert.equal(release,'0.16.29')
  cpSync(base,dir,{recursive:true})
  for(const [file,hash] of Object.entries(drivers)){
    let text=readFileSync(join(dirname(import.meta.dirname),file),'utf8')
    assert.equal(digest(text),hash,file)
    if(file==='src/sprint-assurance.mjs')for(const [before,after] of terms){
      const marker="'skill-factory','"+before+"'"
      assert.equal(text.split(marker).length,2)
      text=text.replace(marker,"'skill-factory','"+after+"'")
    }
    // Never replace any file supplied by the target version.
    writeFileSync(join(dir,file),text,{flag:'wx',mode:0o600})
  }
}
const load=(dir,path)=>import(pathToFileURL(join(dir,path)).href)
const run=(dir,path)=>JSON.parse(execFileSync(process.execPath,[join(dir,path)],{cwd:dir,timeout:120000}))
function recorder(rows,prefix,method){
  return (n,observed,expected,details={})=>{
    const id=prefix+'-'+String(n).padStart(3,'0')
    rows.push({id,ok:same(observed,expected),method,evidence:{observed,expected,...details}})
  }
}
function rejection(action){
  try{action()}catch(error){return error.message}
  return null
}

async function handoffs(rows,dir){
  const {prepareScenario,sprintAssurance}=await load(dir,'src/sprint-assurance.mjs')
  const scenario=prepareScenario()
  const {normal,sprints,outputs,faults}=sprintAssurance(scenario)
  const order=sprints.flatMap(s=>s.transfers.map(t=>t.id))
  assert.equal(order.length,26)
  assert.deepEqual(order,Object.keys(outputs))
  assert.equal(normal.accepted,26)
  const add=recorder(rows,'SPR','現行の11題から再構成した受け渡しを改変し、合成試験で最初の停止位置と理由を照合')
  function result(n,key,detected,injected,retest){
    const {status,id,reason,accepted}=detected
    const observed={status,id,reason,accepted}
    const expected={status:'held',id:key,reason:key==='incident'?'SOURCE_CHANGED':'MISMATCH',accepted:order.indexOf(key)}
    if(retest){
      observed.retest=retest
      expected.retest=normal
    }
    const original=digest(JSON.stringify(outputs[key]))
    assert.notEqual(original,injected)
    add(n,observed,expected,{original,injected})
  }
  function alter(n,key,damage){
    const packet=structuredClone(outputs)
    damage(packet[key])
    result(n,key,scenario.check(packet),digest(JSON.stringify(packet[key])))
  }
  alter(1,'scope',p=>p.dependency.reverse())
  alter(2,'backlog',p=>p[5][2]=p[4][2])
  alter(3,'environment',p=>p.input='別版')
  alter(4,'impact',p=>p.fixed=p.fixed.slice(0,-1))
  alter(5,'counterexample',p=>p.decision.record=outputs.impact.fixed)
  alter(6,'renewal',p=>p.states.splice(1,1))
  alter(7,'billing',p=>p.newYen=904)
  alter(8,'contract',p=>p.rest=p.soap)
  alter(9,'migration',p=>p.match.changes.push({fields:['feeYen']}))
  alter(10,'screen',p=>p.after.id=1234)
  alter(11,'authorization',p=>p.reader.renew=true)
  alter(12,'performance',p=>p.savedTiming[0].runs--)
  rows.at(-1).method+='。同梱済みの計測集計を対象とし、処理時間の再測定は含まない。'
  alter(13,'draft',p=>p.test='LAB-TC-03')
  alter(14,'delivery',p=>p.hashes.reverse())
  alter(15,'candidate',p=>p.reason='LAB-TC-01')
  alter(16,'evaluation',p=>p.product='passed')
  alter(17,'maintenance',p=>p.restore=p.candidate)
  alter(18,'release',p=>p.decision='verified')
  const repaired=['conditions','design','policy','document','coverage','agreement','incident','handover']
  assert.equal(faults.length,repaired.length)
  faults.forEach(({detected,injected,retest},i)=>result(19+i,repaired[i],detected,injected,retest))
  alter(27,'scope',p=>p.commitment=true)
  alter(28,'environment',p=>p.send=true)
  alter(29,'document',p=>p.pending='')
  alter(30,'design',p=>p.approved=true)
  alter(31,'impact',p=>p.counts.hold=0)
  alter(32,'impact',p=>p.report[0]=p.report[0].replace('000000001234','00001234'))
  alter(33,'screen',p=>p.after.fee++)
  alter(34,'authorization',p=>p.otherTenant=p.reader)
  alter(35,'authorization',p=>p.otherBranch=p.reader)
  alter(36,'performance',p=>p.threshold=0)
  alter(37,'handover',p=>p.expected=p.base)
  alter(38,'maintenance',p=>p.retest=[])
  alter(39,'maintenance',p=>p.published=true)
  alter(40,'coverage',p=>p.humanAcceptance='passed')
  alter(41,'release',p=>p.stop.splice(1,1))
}

function business(rows){
  const add=recorder(rows,'SPR','現行の会員モデルで合成4会員の境界値・不整合を再試験')
  const old=fixture(), {rows:data,register}=migrate(old), first=data[0], numbers=new NumberMap(register)
  add(42,[first,data[2]].map(({tenant,memberId,contract})=>[tenant,memberId,contract]),
    [['A','000000001234','K0001'],['B','000000001234','K0003']])
  add(43,rejection(()=>legacyRecord({...old[0],memberId:'１'.repeat(8)})),'BAD_ID')
  add(44,rejection(()=>legacyRecord({...old[0],feeYen:1e10})),'BAD_AMOUNT')
  add(45,nextId('000099999999'),'000100000000')
  add(46,rejection(()=>nextId('999999999999')),'EXHAUSTED')
  for(const [n,key,value] of [[47,'memberId','123400001234'],[48,'legacyId','00000010']]){
    const pair=[register[0],{...register[0],[key]:value}]
    add(n,rejection(()=>new NumberMap(pair)),'DUPLICATE_MAPPING',{pair})
  }
  const alternate=new NumberMap([{...register[0],legacyId:'87654321'}])
  add(49,partnerRecord(first,alternate).record,'876543210000001005')
  const clerk={id:'x',role:'clerk',tenant:'A',branch:'01'}, boss={...clerk,id:'y',role:'approver'}
  const flow=new Renewals(), submit=(row=first)=>flow.request(clerk,row,'2027-01'), ref=submit()
  function forbidden(n,actor){
    add(n,rejection(()=>flow.decide(actor,ref,'ACCEPTED')),'FORBIDDEN',{actor,ref})
  }
  forbidden(50,{...boss,id:'x'})
  add(51,rejection(()=>submit({...first,contract:'K9999'})),'DUPLICATE_REQUEST')
  forbidden(52,{...boss,branch:'02'})
  flow.decide(boss,ref,'RETURNED')
  const replacement=submit()
  add(53,[ref!==replacement,rejection(()=>flow.decide(boss,ref,'ACCEPTED'))],[true,'BAD_TRANSITION'],{ref,replacement})
  flow.decide(boss,replacement,'ACCEPTED')
  flow.history[0].actor='z'
  add(54,flow.history[0].actor,'x')
  const period='2026-11',bill=issue(first,period,25),partial=settle(bill,900),paid=settle(partial,5)
  add(55,issue(first,'2026-10',25,1).total,1005)
  add(56,[bill.state,rejection(()=>issue(first,period,26))],['ISSUED','AFTER_CUTOFF'])
  add(57,[partial.due,paid.due,paid.state],[5,0,'PAID'])
  add(58,rejection(()=>settle(partial,6)),'PAYMENT_REJECTED',{due:partial.due})
  add(59,[cancel(bill).state,rejection(()=>cancel(partial)),rejection(()=>cancel(paid))],
    ['CANCELLED','PAID_OR_PARTIAL','PAID_OR_PARTIAL'])
  const ledger=new ImportLedger(numbers), receive=line=>ledger.receive('A','r',line)
  add(60,rejection(()=>receive('00001234')),'BAD_FIXED_WIDTH')
  add(61,rejection(()=>receive('0'.repeat(18))),'ID_MAP_REQUIRED')
  const line=legacyRecord(old[0])
  add(62,receive(line),{state:'RECEIVED',tenant:'A',memberId:'000000001234',feeYen:1005},{line})
  add(63,receive(line).state,'REPLAY')
  add(64,[rejection(()=>receive(legacyRecord(old[1]))),receive(line).state],['CONFLICTING_REPLAY','REPLAY'])
  const differences=changed=>reconcile(old,changed,register).differences
  add(65,differences(data.slice(1)),[['missing','A/000000001234']])
  add(66,differences([...data,first]),[['duplicate','A/000000001234']])
  add(67,differences([...data,{...first,memberId:'111111111111'}]),[['extra','A/111111111111']])
  add(68,screen({...clerk,role:'unknown'},first),null)
  const reversed=data.toReversed(), indexed=nightly(data,reversed),scan=nightly(data,reversed,false)
  add(69,{indexed,head:indexed[0]},{indexed:scan,head:'B,000099999999,K0004,1100'})
  add(70,rejection(()=>nightly(data,[{...first,tenant:'B'}])),'UNMATCHED_CONTRACT')
}

async function history(rows,dir){
  const add=recorder(rows,'REC','現行の合成履歴3版と5差分を再計算し、要約の再構成・破損検出を確認')
  const {replay}=await load(dir,'tools/continuity.mjs')
  const {versions}=replay(),story=storyReplay()
  const root=join(dir,'examples/story'), input=join(root,'history.json'),file=join(dir,'memo.json')
  const source=read(input)
  const {sha256}=checkpoint(root,input,file)
  assert.equal(sha256,versions[2].sha256)
  const memo=resume(root,input,file,sha256)
  assert.equal(memo.release,release)
  assert.equal(story.ledger,digest(JSON.stringify(read(join(root,'story.json')))))
  add(1,{failed:memo.decisions[0].failed,trials:story.trials.map(t=>t.observations.map(x=>x.outcome))},
    {failed:['TC-01','TC-02'],trials:[['failed','failed'],['passed','passed']]})
  add(2,versions.slice(1).map(v=>v.tests[2]),[['TC-03','passed'],['TC-03','passed']])
  add(3,[memo.decisions[2].failed,memo.results[3].outcome,memo.results[3].expected],[['TC-04'],'passed','要確認'])
  add(4,[memo.review.status,memo.review.ref],['pending',null],{unrechecked:memo.review.unrechecked})
  add(5,[versions[2].tests[4],memo.results[4].scope],[['TC-05','pending'],'live'])
  add(6,memo.questions.map(q=>[q.id,q.owner]),[['Q-01','doc-1'],['Q-02','ba-1']])
  add(7,[memo.results[4].testOwner,memo.assignmentRule.includes('責任者へ戻す')],[null,true],{rule:memo.assignmentRule})
  function corrupt(n,damage,error){
    const copy=structuredClone(source)
    damage(copy.revisions)
    add(n,rejection(()=>compact(root,copy)),error,{injected:digest(JSON.stringify(copy))})
  }
  corrupt(8,r=>r.splice(1,1),'訂正順または理由が不正です')
  corrupt(9,r=>r[2].ledger.plan.project='other','案件・所有者・変更範囲の不一致')
  corrupt(10,r=>r[1].questions[0].id='Q-01','未決事項の不備または重複')
  corrupt(11,r=>r[2].ledger.attempts[1].change.sha256='0'.repeat(64),'作業ファイルまたは証跡の版不一致')
  add(12,rejection(()=>resume(root,input,file,versions[0].sha256)),'引き継ぎの指紋不一致',{sha256,wrong:versions[0].sha256})
}

function parallel(rows,dir){
  const add=recorder(rows,'REC','合成案の単独処理と並行2プロセスの競合・訂正・再提出を照合。保存と排他作成は試験用の処理。')
  const {cases:c,archive}=run(dir,'tools/parallel-work.mjs')
  const {single,parallel,collision,owner,stale,lateEdit,interrupt}=c
  add(18,[parallel.codes,parallel.candidate],[[0,0],single.candidate])
  add(19,[collision.blocked,collision.candidate,collision.pins.map(h=>digest(archive[h]))],
    [['CONFLICT','OWNERSHIP'],null,collision.pins])
  add(20,owner.blocked,['OWNERSHIP'])
  add(21,stale.blocked,['STALE_BASE'])
  add(22,[lateEdit.blocked,lateEdit.current['screen.txt'].includes('2010'),lateEdit.overwrites],
    [['SOURCE_CHANGED'],true,0],{screen:lateEdit.current['screen.txt']})
  add(23,[interrupt.blocked,interrupt.retry.candidate],[['PROPOSAL_CHANGED','INVALID_PROPOSAL'],single.candidate])
  const slots=Object.values(c).map(x=>[x.slotReclaim,x.overwrites])
  add(24,slots,Array(7).fill(['EEXIST',0]),{cases:Object.keys(c)})
  add(25,[single,parallel].map(x=>[x.approval.decision,x.applied]),[['hold',false],['hold',false]])
}

function migration(rows,dir){
  const add=recorder(rows,'REC','一時領域の別プロセスで合成10万件を移行・復帰し、2法人4明細の受付を再現')
  const {first,partial,afterLost,resumed,repeated,comparison:c,recovery:r,ledger:l,snapshot,finalHash}=
    run(dir,'tools/migration-recovery.mjs')
  add(26,[partial.fragmentBytes>0,first.to,partial.retained],[true,49999,49999],{fragmentBytes:partial.fragmentBytes})
  add(27,[afterLost,resumed],[50001,{from:50001,to:100000,complete:true}])
  add(28,[repeated,c.keys],[{from:100000,to:100000,complete:true},100000],{finalHash})
  add(29,[c.parity.feeYen,c.parity.differences,Object.values(c.totals).map(t=>t.count)],
    [['102397823862','102397823862'],[],Array(10).fill(10000)],{totals:c.totals})
  add(30,[r.before,r.afterSent],[100000,99999])
  add(31,r.stopped.sent,'SENT_HISTORY')
  add(32,r.stopped.oneYen,'TARGET_CHANGED',{deltaYen:1})
  add(33,r.stopped.sameDay,'OUTBOX_CHANGED')
  add(34,[r.stopped.newMember,r.newMember],['TARGET_CHANGED','HOLD'])
  add(35,[r.mode,r.after,r.retained],['LEGACY',0,100000])
  add(36,r.restoredHash,snapshot)
  add(37,l.concurrent,['RECEIVED','REPLAY'])
  add(38,l.changed,'DETAIL_MISMATCH')
  add(39,l.misrouted,'ROUTE_MISMATCH')
  add(40,[l.afterLostReply,l.batches,l.rows],['REPLAY',2,4],{ledger:l.hash})
  const small=recorder(rows,'REC','合成4件の再開点・控えを個別に破損し、現行モデルの拒否理由を照合')
  const source=fixture(),prior=migrate(source,null,2)
  const invalid=change=>rejection(()=>advance(source,prior.snapshot,{...prior,...change},2))
  small(41,invalid({complete:true}),'BAD_COMPLETION',{processed:prior.rows.length})
  small(42,invalid({register:[]}),'BAD_CHECKPOINT',{removedMappings:prior.register.length})
  const reversed=prior.rows.toReversed()
  small(43,invalid({rows:reversed}),'BAD_CHECKPOINT',{order:reversed.map(r=>r.contract)})
  small(44,rejection(()=>rollback(migrate(source),source.toReversed())),'BACKUP_CHANGED')
}

export async function measure(){
  const temp=mkdtempDisposableSync(join(tmpdir(),'ai-se-sprint-'))
  try{
    const rows=[],dir=temp.path
    stage(dir)
    await handoffs(rows,dir)
    business(rows)
    await history(rows,dir)
    parallel(rows,dir)
    migration(rows,dir)
    return {rows,notes:[
      '0.16.29の一時複製に0.15の試験コード5本だけを追加。0.15の保存結果は判定に使わない。',
      'SPR-001〜041は合成受け渡しの試験。判定器は試験用で、現行製品が自動で停止することや人間の受入を示さない。',
      '試験側のskill-factory本文参照を現行の同義箇所に更新。'+terms.map(pair=>pair.join(' → ')).join('、')+'。',
      'REC-013〜017は現行要約に対する同条件の3回答が必要。REC-045〜048は段階更新・復帰・解除の再試験を行っていない。'
    ]}
  }finally{temp.remove()}
}

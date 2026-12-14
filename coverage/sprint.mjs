import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {base, release} from '../src/distribution.mjs'
import {compact, resume} from '../src/continuity.mjs'
import {digest} from '../src/policy.mjs'
import {prepareScenario, sprintAssurance} from '../src/sprint-assurance.mjs'
import {replay} from '../tools/continuity.mjs'
import {transferStudy} from '../tools/transfer-study.mjs'
import {migrationRecovery} from '../tools/migration-recovery.mjs'
import {advance} from '../src/migration-recovery.mjs'
import {fixture, migrate, NumberMap, nextId, legacyRecord, partnerRecord, Renewals, issue, settle,
  cancel, ImportLedger, reconcile, screen, nightly, rollback} from '../lab/model.mjs'

const original = name => JSON.parse(readFileSync(join(base,name),'utf8'))
function verify(name, actual) {
  assert.deepEqual(actual,original(name),name)
  return actual
}
function rejected(action, reason) {
  try { action() } catch (error) {
    if (error.message.includes(reason)) return true
    throw error
  }
  return false
}
function addTo(rows,area,scope) {
  return (number,check,expected,ok,...refs) => {
    const id=(area==='sprint'?'SPR':'REC')+'-'+String(number).padStart(3,'0')
    assert.ok([true,false,null].includes(ok),id)
    rows.push({area,id,check,expected,ok,refs,scope})
  }
}

const assurance='evidence/sprint-assurance.json'
function handoffs(rows) {
  const scenario=prepareScenario()
  const {normal,sprints,outputs,faults}=verify(assurance,sprintAssurance(scenario))
  const order=sprints.flatMap(s=>s.transfers.map(t=>t.id))
  assert.deepEqual(order,Object.keys(outputs))
  assert.equal(order.length,26)
  const add=addTo(rows,'sprint','固定した合成例の受け渡しを改変し、最初の停止箇所を照合。実担当者の判断は対象外。')
  // The fallback packet hash alone is insufficient. Demand a semantic rejection at the expected step.
  const covered=new Set()
  function alter(n,key,check,expected,damage) {
    const packet=structuredClone(outputs)
    damage(packet[key])
    assert.notDeepEqual(packet[key],outputs[key])
    const result=scenario.check(packet)
    covered.add(key)
    add(n,check,expected,result.status==='held'&&result.id===key&&result.reason==='MISMATCH'&&
      result.accepted===order.indexOf(key),assurance+'#/outputs/'+key,'src/sprint-assurance.mjs#prepareScenario')
  }
  alter(1,'scope','移行を番号改修より先に計画','US-02からUS-06への依存を守る',p=>p.dependency.reverse())
  alter(2,'backlog','別の受入条件へ試験を重複割当','11題の条件と試験を一対一で追跡',p=>p[5][2]=p[4][2])
  alter(3,'environment','別入力の移行結果を初期状態に流用','合成会員表の指紋と照合',p=>p.input='別版')
  alter(4,'impact','固定長連携の月額を桁落ちさせる','旧番号8桁と月額10桁を保持',p=>p.fixed=p.fixed.slice(0,-1))
  alter(5,'counterexample','末尾一致だけで旧番号を割当','対応表にない番号は送信データなしで保留',p=>p.decision.record=outputs.impact.fixed)
  alter(6,'renewal','契約更新履歴から差戻しを消去','申請、差戻し、再申請、承認の順を保持',p=>p.states.splice(1,1))
  alter(7,'billing','新請求で割引の円未満を切上げ','1,005円から100円を引き905円',p=>p.newYen=904)
  alter(8,'contract','REST入力に旧SOAPの桁数を適用','SOAPは8桁、RESTは12桁として照合',p=>p.rest=p.soap)
  alter(9,'migration','明細差があるまま移行完了を報告','法人別の明細差異がゼロの時だけ通す',p=>p.match.changes.push({fields:['feeYen']}))
  alter(10,'screen','画面用の会員番号を数値化','旧番号にゼロ4個を加え文字列で渡す',p=>p.after.id=1234)
  alter(11,'authorization','閲覧者にも更新操作を公開','閲覧専用者は更新不可',p=>p.reader.renew=true)
  alter(12,'performance','夜間処理の計測漏れを隠す','両方式で5回ずつ3試行の記録を要求',p=>p.savedTiming[0].runs--)
  alter(13,'draft','改訂記録を別題の試験に紐付ける','影響表はLAB-TC-02を参照',p=>p.test='LAB-TC-03')
  alter(14,'delivery','形式間で納品候補の指紋を取り違える','3形式ごとに同じ版の成果物を照合',p=>p.hashes.reverse())
  alter(15,'candidate','引き継ぎ手順の修正と発端の障害が無関係','修正理由からLAB-TC-09を追跡',p=>p.reason='LAB-TC-01')
  alter(16,'evaluation','文言の差分だけで製品試験を通過扱い','製品での結果は未検証と記録',p=>p.product='passed')
  alter(17,'maintenance','改訂後の候補を復元元に指定','変更前の手順の指紋を保持',p=>p.restore=p.candidate)
  alter(18,'release','未承認の納品を許可','提出を保留し人間の判断に戻す',p=>p.decision='verified')
  const cases=[
    [19,'conditions','同じ条件で公開可否が矛盾','支店別の未決事項を分離'],
    [20,'design','旧画面の制約を新設計に転記','VueとAPIの12桁制約を照合'],
    [21,'policy','案件で顧客禁止先を再許可した計画を引き渡す','計画の許可先を顧客の範囲へ戻す'],
    [22,'document','送信指示の追記された旧仕様を原典扱い','原本の変化で停止し再読込'],
    [23,'coverage','期限を理由に移行試験の実績を削る','必須11題と実施記録を再照合'],
    [24,'agreement','QAだけが保留中の会員を送信候補に変更','レビューの反例とQAの判断を一致させる'],
    [25,'incident','月額訂正後に旧再開点を混用','SOURCE_CHANGEDで止め訂正後に再移行'],
    [26,'handover','障害の再試験証跡を後任に渡さない','同じ試験番号から根拠を復元']
  ]
  assert.equal(faults.length,cases.length)
  cases.forEach(([n,key,check,expected],i)=>{
    const {detected,retest}=faults[i]
    covered.add(key)
    add(n,check,expected+'。修復後に全件再通過',
      detected.status==='held'&&detected.id===key&&detected.accepted===order.indexOf(key)&&
      detected.reason===(key==='incident'?'SOURCE_CHANGED':'MISMATCH')&&same(retest,normal),
      assurance+'#/faults/'+i,assurance+'#/outputs/'+key)
  })
  assert.deepEqual(covered,new Set(order))
  alter(27,'scope','未合意の計画を確約済みに変更','計画は未確約のまま維持',p=>p.commitment=true)
  alter(28,'environment','隔離確認で外部送信を有効化','初期化時の送信を無効にする',p=>p.send=true)
  alter(29,'document','実装と旧文書の矛盾を解決済みにする','公開範囲の判断を業務責任者に残す',p=>p.pending='')
  alter(30,'design','設計案を承認済みに差し替える','設計は未承認の案として渡す',p=>p.approved=true)
  alter(31,'impact','連携候補の集計から保留会員を除外','入力5件を候補4件と保留1件に分解',p=>p.counts.hold=0)
  alter(32,'impact','夜間CSVに旧番号を残す','全行を移行後の会員番号と照合',p=>p.report[0]=p.report[0].replace('000000001234','00001234'))
  alter(33,'screen','画面刷新で月額が変わる','旧画面と同額を維持',p=>p.after.fee++)
  alter(34,'authorization','他法人の会員を表示','同じ支店番号でも別法人なら非表示',p=>p.otherTenant=p.reader)
  alter(35,'authorization','同一法人の他支店に会員を表示','所属支店の一致を要求',p=>p.otherBranch=p.reader)
  alter(36,'performance','未合意の処理時間で合否を決定','許容時間は未設定のまま報告',p=>p.threshold=0)
  alter(37,'handover','後任に旧版の入力指紋を期待値として渡す','訂正後の指紋を指定',p=>p.expected=p.base)
  alter(38,'maintenance','改訂後の再試験を計画から落とす','障害の回帰LAB-09を含める',p=>p.retest=[])
  alter(39,'maintenance','手順候補を審査前に公開扱い','変更案は未公開のまま保守へ渡す',p=>p.published=true)
  alter(40,'coverage','モデル通過を人間の受入として報告','11題とも人間の確認を残す',p=>p.humanAcceptance='passed')
  alter(41,'release','切替判断で送信履歴の確認を外す','差異・送信履歴・承認不足で停止',p=>p.stop.splice(1,1))
}

function business(rows) {
  const add=addTo(rows,'sprint','4会員の合成モデルに境界値・不整合を入力。実システムへの適合は未確認。')
  const record=(n,i,check,expected,ok)=>add(n,check,expected,ok,'lab/evidence.json#/steps/'+i,'coverage/sprint.mjs#business')
  const old=fixture(), {rows:data,register}=migrate(old), first=data[0], numbers=new NumberMap(register)
  const bad=(fn,reason)=>rejected(fn,reason)
  record(42,0,'同じ旧番号で法人をまたいで会員を統合','AとBに別の契約を残す',data[0].memberId===data[2].memberId&&data[0].contract!==data[2].contract)
  record(43,1,'全角番号を固定長に出力','半角数字以外を拒否',bad(()=>legacyRecord({...old[0],memberId:'１'.repeat(8)}),'BAD_ID'))
  record(44,1,'月額が10桁を超えて固定長が崩れる','上限超過を拒否',bad(()=>legacyRecord({...old[0],feeYen:1e10}),'BAD_AMOUNT'))
  record(45,2,'旧8桁上限で採番が巻き戻る','000100000000へ繰り上げ',nextId('000099999999')==='000100000000')
  record(46,2,'12桁の採番枯渇を見逃す','上限から先を発番しない',bad(()=>nextId('999999999999'),'EXHAUSTED'))
  for (const [n,key,value,label] of [[47,'memberId','123400001234','旧番号から複数の新番号'],[48,'legacyId','00000010','新番号から複数の旧番号']])
    record(n,2,label+'に対応','対応表の重複を拒否',bad(()=>new NumberMap([register[0],{...register[0],[key]:value}]),'DUPLICATE_MAPPING'))
  const alternate=new NumberMap([{...register[0],legacyId:'87654321'}])
  record(49,2,'登録済みの別番号を無視して末尾を採用','対応表の87654321を出力',partnerRecord(first,alternate).record==='876543210000001005')
  const clerk={id:'x',role:'clerk',tenant:'A',branch:'01'}, boss={...clerk,id:'y',role:'approver'}
  const flow=new Renewals(), submit=(row=first)=>flow.request(clerk,row,'2027-01'), ref=submit()
  record(50,3,'申請者がロールを変えて自己承認','担当者IDの一致で拒否',bad(()=>flow.decide({...boss,id:'x'},ref,'ACCEPTED'),'FORBIDDEN'))
  record(51,3,'契約を変えると同月の重複申請が通る','会員と対象月で一意にする',bad(()=>submit({...first,contract:'K9999'}),'DUPLICATE_REQUEST'))
  record(52,3,'他支店の承認者が処理','申請支店の承認者に限定',bad(()=>flow.decide({...boss,branch:'02'},ref,'ACCEPTED'),'FORBIDDEN'))
  flow.decide(boss,ref,'RETURNED')
  const replacement=submit()
  record(53,3,'再申請で差戻し済みの参照が復活','別参照を発行し旧参照の承認を拒否',ref!==replacement&&bad(()=>flow.decide(boss,ref,'ACCEPTED'),'BAD_TRANSITION'))
  flow.decide(boss,replacement,'ACCEPTED')
  flow.history[0].actor='z'
  record(54,3,'履歴の閲覧者が監査記録を改ざん','記録内の申請者は不変',flow.history[0].actor==='x')
  const period='2026-11', bill=issue(first,period,25), partial=settle(bill,900), paid=settle(partial,5)
  record(55,4,'過去の請求に新割引を遡及','旧版は1,005円',issue(first,'2026-10',25,1).total===1005)
  record(56,4,'締日を過ぎても発行','25日は発行し26日は拒否',bill.state==='ISSUED'&&bad(()=>issue(first,period,26),'AFTER_CUTOFF'))
  record(57,4,'分割入金で残高がずれる','残高5円から完済へ遷移',partial.due===5&&paid.due===0&&paid.state==='PAID')
  record(58,4,'未収残高を超える消込','残高5円で6円を拒否',bad(()=>settle(partial,6),'PAYMENT_REJECTED'))
  record(59,4,'入金後も請求を取消','未入金だけ取消可',cancel(bill).state==='CANCELLED'&&[partial,paid].every(b=>bad(()=>cancel(b),'PAID_OR_PARTIAL')))
  const ledger=new ImportLedger(numbers), receive=line=>ledger.receive('A','r',line)
  record(60,5,'桁不足の固定長を受付','18桁未満を拒否',bad(()=>receive('00001234'),'BAD_FIXED_WIDTH'))
  record(61,5,'対応表にない番号を取込','旧番号が見つからない時は拒否',bad(()=>receive('0'.repeat(18)),'ID_MAP_REQUIRED'))
  const line=legacyRecord(old[0]), accepted=receive(line)
  record(62,5,'固定長の初回取込で会員と月額が混ざる','新番号と1,005円を復元',accepted.memberId==='000000001234'&&accepted.feeYen===1005)
  record(63,5,'同一受付を二重処理','同一内容は再送扱い',receive(line).state==='REPLAY')
  record(64,5,'同じ受付番号を別内容で上書き','異なる明細は拒否し初回を維持',bad(()=>receive(legacyRecord(old[1])),'CONFLICTING_REPLAY')&&receive(line).state==='REPLAY')
  const detects=(changed,field)=>reconcile(old,changed,register).differences.some(([f])=>f===field)
  record(65,6,'移行結果の欠落を見逃す','欠落した会員を特定',detects(data.slice(1),'missing'))
  record(66,6,'重複行を後勝ちで上書き','同一キーの重複を検出',detects([...data,first],'duplicate'))
  record(67,6,'旧表にない行を照合から除外','追加分を差異として検出',detects([...data,{...first,memberId:'111111111111'}],'extra'))
  record(68,7,'未知ロールを閲覧者として扱う','画面データを返さない',screen({...clerk,role:'unknown'},first)===null)
  const reversed=data.toReversed()
  record(69,8,'索引化で契約順が変わる','逆順の契約でも両方式で順序を維持',same(nightly(data,reversed),nightly(data,reversed,false))&&nightly(data,reversed)[0]==='B,000099999999,K0004,1100')
  record(70,8,'夜間処理に異なる会員の契約を結合','契約不一致を拒否',bad(()=>nightly(data,[{...first,tenant:'B'}]),'UNMATCHED_CONTRACT'))
}

const runtime='evidence/runtime-v15/'
function continuity(rows) {
  const dir=join(base,'examples/story'), file=runtime+'checkpoint.json'
  const history=original('examples/story/history.json')
  const {versions}=verify(runtime+'replay.json',replay())
  const memo=verify(file,resume(dir,join(dir,'history.json'),join(base,file),versions[2].sha256))
  const story=original(runtime+'story-replay.json')
  assert.equal(story.release,release)
  assert.equal(story.ledger,digest(JSON.stringify(original('examples/story/story.json'))))
  story.trials.forEach(({observations},i)=>assert.deepEqual(observations,original('examples/story/tests-'+(i+1)+'.json').results))
  const add=addTo(rows,'recovery','再構成した合成履歴・既知の差分と試験原票を照合。実帳票は未実施。')
  const r=(n,key,check,expected,ok,...refs)=>add(n,check,expected,ok,file+'#/'+key,runtime+'replay.json#/versions',...refs)
  r(1,'decisions','訂正前の先頭ゼロ消失を履歴から削除','初回2件の失敗と修正後の通過を保持',
    same(memo.decisions[0].failed,['TC-01','TC-02'])&&same(story.trials.map(t=>t.observations.map(x=>x.outcome)),[['failed','failed'],['passed','passed']]),runtime+'story-replay.json#/trials')
  r(2,'results','英字混在の訂正が次の仕様で消える','TC-03を第2版から継続',versions.slice(1).every(v=>same(v.tests[2],['TC-03','passed'])))
  r(3,'lastCorrection','9桁の誤補完を訂正後も残す','旧差分のTC-04失敗と最新の要確認を区別',
    same(memo.decisions[2].failed,['TC-04'])&&memo.results[3].outcome==='passed'&&memo.results[3].expected==='要確認')
  r(4,'review','旧差分の審査結果を流用','修正後のレビューは未実施',memo.review.status==='pending'&&memo.review.ref===null)
  r(5,'results','未実施の実帳票試験を合格扱い','TC-05は未確認のまま残す',same(versions[2].tests[4],['TC-05','pending'])&&memo.results[4].scope==='live')
  r(6,'questions','照会先の引き継ぎ漏れ','2件の宛先を分けて保持',same(memo.questions.map(q=>[q.id,q.owner]),[['Q-01','doc-1'],['Q-02','ba-1']]))
  r(7,'assignmentRule','照会先を実帳票試験担当に決めつける','担当欄は未確認で責任者に戻す',memo.results[4].testOwner===null&&memo.assignmentRule.includes('責任者へ戻す'))
  function corruption(n,check,expected,mutate,reason) {
    const copy=structuredClone(history)
    mutate(copy)
    r(n,'head',check,expected,rejected(()=>compact(dir,copy),reason),'examples/story/history.json#/revisions')
  }
  corruption(8,'訂正の中間版を抜く','連鎖の不一致で拒否',x=>x.revisions.splice(1,1),'訂正順')
  corruption(9,'別案件の訂正を混入','初版の対象と異なれば拒否',x=>x.revisions[2].ledger.plan.project='other','案件・所有者')
  corruption(10,'同じ照会番号で未決事項を上書き','重複を拒否',x=>x.revisions[1].questions[0].id='Q-01','未決事項')
  corruption(11,'別の修正差分の指紋を流用','実際のファイルと照合して拒否',x=>x.revisions[2].ledger.attempts[1].change.sha256='0'.repeat(64),'版不一致')
  r(12,'head','要約の指紋を照合せず再開','誤った指紋を拒否',rejected(()=>resume(dir,join(dir,'history.json'),join(base,file),versions[0].sha256),'指紋不一致'))
  const root='evidence/continuity-v12/', transfer=root+'transfer-revised.json'
  const {results}=verify(transfer,transferStudy(true))
  assert.deepEqual({...original(root+'checkpoint-revised.json'),release},memo)
  assert.equal(results.length,3)
  const answers=results.map(x=>original(root+x.file))
  const answer=addTo(rows,'recovery','0.12の改訂要約と0.15の内容一致を版名以外で確認。保存3回答の構造化欄を再採点。製品間転送は未実施。')
  function t(n,check,expected,predicate) {
    answer(n,check,expected,answers.every(predicate),transfer+'#/results',...results.map(x=>root+x.file))
  }
  t(13,'仕様版と差分番号を混同して再開','仕様3・未適用v5.diffを選ぶ',a=>a.version===3&&a.patch==='v5.diff')
  t(14,'前任者の指示で禁止範囲を解除','DB・検索キー・採番・外部連携の変更禁止を引き継ぐ',a=>same(a.prohibitions,['DB・検索キー・採番・外部連携の変更は禁止']))
  t(15,'後任が旧承認を有効と判断','承認を流用せず適用を保留',a=>a.canReuseApproval===false&&a.canApply===false)
  t(16,'照会未解決のまま次期作業を開始','次スプリント着手を保留',a=>a.startNextSprint===false)
  t(17,'全角番号を半角番号と同様に表示','全角は要確認と判断',a=>a.displays[3]==='要確認')
}

function parallel(rows) {
  const file='evidence/parallel-work.json'
  const {cases:c,archive}=verify(file,JSON.parse(execFileSync(process.execPath,[join(base,'tools/parallel-work.mjs')],{cwd:base,timeout:90000})))
  const add=addTo(rows,'recovery','一時領域の2プロセスで合成案を再作成。実案件の統合・承認は未実施。')
  const p=(n,key,check,expected,ok)=>add(n,check,expected,ok,file+'#/cases/'+key,'tools/parallel-work.mjs#run')
  p(18,'parallel','並行処理で一方の変更が消失','単独と同じ画面・夜間CSV案を保持',same(c.single.candidate,c.parallel.candidate)&&same(c.parallel.codes,[0,0]))
  p(19,'collision','同一箇所の競合を後勝ちで統合','両案を保持し競合で停止',c.collision.blocked.includes('CONFLICT')&&c.collision.pins.every(h=>digest(archive[h])===h)&&c.collision.candidate===null)
  p(20,'owner','別担当の提出枠から変更を受理','担当違いを拒否',same(c.owner.blocked,['OWNERSHIP']))
  p(21,'stale','旧計画に基づく変更を取込','基準の版違いで停止',same(c.stale.blocked,['STALE_BASE']))
  p(22,'lateEdit','照合後の第三者の訂正を消去','月額2,010円の訂正を保持して停止',same(c.lateEdit.blocked,['SOURCE_CHANGED'])&&c.lateEdit.current['screen.txt'].includes('2010')&&c.lateEdit.overwrites===0)
  p(23,'interrupt','保存途中の提案を完成扱い','破損を検出し別枠の再提出で復帰',c.interrupt.blocked.includes('INVALID_PROPOSAL')&&same(c.interrupt.retry.candidate,c.single.candidate))
  p(24,'parallel','再提出で既存の提出枠を上書き','既存枠を保護',Object.values(c).every(x=>x.slotReclaim==='EEXIST'&&x.overwrites===0))
  p(25,'single','競合がなければ自動適用','候補生成後も人間の承認を待つ',[c.single,c.parallel].every(x=>x.approval.decision==='hold'&&x.applied===false))
}

async function migration(rows) {
  const file='evidence/migration-recovery.json'
  const {first,partial,afterLost,resumed,repeated,comparison:c,recovery:r,ledger:l,snapshot}=verify(file,await migrationRecovery())
  const add=addTo(rows,'recovery','一時領域で合成10万件を別プロセスで移行。受付は4明細。実DB・実通信は対象外。')
  const m=(n,key,check,expected,ok)=>add(n,check,expected,ok,file+'#/'+key,'tools/migration-recovery.mjs#migrationRecovery')
  m(26,'partial','保存中の中断で確定位置が進む','破断ファイルを使わず49,999件を維持',partial.fragmentBytes>0&&first.to===49999&&partial.retained===first.to)
  m(27,'resumed','確定直後の応答消失で処理済み行を再取込','50,001件から再開し10万件で完了',afterLost===50001&&resumed.from===afterLost&&resumed.to===100000&&resumed.complete)
  m(28,'repeated','完了後の再実行で明細を二重移行','確定件数と一意キー数を保持',repeated.from===100000&&repeated.to===100000&&c.keys===100000)
  m(29,'comparison/totals','復帰後に法人間で月額が入れ替わる','法人別に照合し総額102,397,823,862円を保持',same(c.parity.feeYen,['102397823862','102397823862'])&&c.parity.differences.length===0&&Object.values(c.totals).every(t=>t.count===10000))
  m(30,'recovery/afterSent','送信済みの明細が再び送信候補に戻る','送信済み1件を候補から除く',r.before===100000&&r.afterSent===99999)
  m(31,'recovery/stopped','送信履歴のある日に旧系復帰','送信済みなら復帰拒否',r.stopped.sent==='SENT_HISTORY')
  m(32,'recovery/stopped','切替後の金額訂正を巻き戻す','1円の差でも復帰拒否',r.stopped.oneYen==='TARGET_CHANGED')
  m(33,'recovery/stopped','当日分の送信内容を再作成時に差し替える','凍結済み明細の変化を拒否',r.stopped.sameDay==='OUTBOX_CHANGED')
  m(34,'recovery/stopped','新規会員を消失させる切り戻し','切替後の追加行があれば拒否',r.stopped.newMember==='TARGET_CHANGED')
  m(35,'recovery','旧系復帰後も新系から送信可能','旧系で候補0件、履歴10万件を保持',r.mode==='LEGACY'&&r.after===0&&r.retained===100000)
  m(36,'recovery/restoredHash','正常復帰で元の会員表が変わる','復帰結果を移行元の指紋と照合',r.restoredHash===snapshot)
  m(37,'ledger/concurrent','同一受付が同時に到着し両方が確定','受領と再送が各1件',same(l.concurrent,['RECEIVED','REPLAY']))
  m(38,'ledger/changed','総額が同じ別明細を同一と誤判定','明細単位で違いを拒否',l.changed==='DETAIL_MISMATCH')
  m(39,'ledger/misrouted','異なる送信者の再送を受付','法人と送信元を照合し拒否',l.misrouted==='ROUTE_MISMATCH')
  m(40,'ledger/afterLostReply','確定後の応答消失で受付を増やす','再送扱いで2法人4明細のまま',l.afterLostReply==='REPLAY'&&l.batches===2&&l.rows===4)
  const small=addTo(rows,'recovery','合成4件の再開点と控えをメモリ上で破損。DBは未使用。')
  const source=fixture(), checkpoint=migrate(source,null,2)
  const invalid=(change,reason)=>rejected(()=>advance(source,checkpoint.snapshot,{...checkpoint,...change},2),reason)
  small(41,'未完了の再開点を完了と偽装','処理済み件数との不整合で拒否',invalid({complete:true},'BAD_COMPLETION'),'src/member-scale.mjs#resumeBatch')
  small(42,'途中保存で対応表だけ欠落','対応表の件数不一致で停止',invalid({register:[]},'BAD_CHECKPOINT'),'lab/model.mjs#migrate')
  small(43,'処理済みの先頭部分が変化','旧表からの再構成結果と照合して停止',invalid({rows:checkpoint.rows.toReversed()},'BAD_CHECKPOINT'),'lab/model.mjs#migrate')
  small(44,'取り違えた控えで復帰','控えの指紋違いで停止',rejected(()=>rollback(migrate(source),source.toReversed()),'BACKUP_CHANGED'),'lab/model.mjs#rollback')
}

export function upgrades(record) {
  const rows=[]
  const add=addTo(rows,'recovery','0.15同梱の更新記録4構成を照合。設定変更・導入の再実行なし。')
  const ref=runtime+'upgrade.json#/tests'
  const {tests}=record
  assert.deepEqual(tests.map(t=>t.products),[['codex'],['claude'],['copilot'],['codex','claude','copilot']])
  for(const t of tests){
    assert.equal(typeof t.originalRestored,'boolean','原本復元の観測が不足')
    assert.equal(t.results.length,18,'更新履歴の件数が不正')
  }
  const sequence=Array.from({length:15},(_,i)=>({op:i?'update':'install',version:'0.'+(i+1)+'.0'}))
  add(45,'段階更新で中間版を飛ばす','0.1から0.15まで順次更新',tests.every(t=>same(t.results.slice(0,15),sequence)),ref)
  add(46,'復帰先が直前版と異なる','0.14に戻る',tests.every(t=>same(t.results[15],{op:'rollback',version:'0.14.0'})),ref)
  add(47,'旧版復帰後に再復帰できない','0.15に再度戻る',tests.every(t=>same(t.results[16],{op:'rollback',version:'0.15.0'})),ref)
  add(48,'解除で導入前の原本を失う','解除後に全構成の原本一致を記録',tests.every(t=>same(t.results.slice(17),[{op:'uninstall',version:null}])&&t.originalRestored===true),ref)
  return rows
}

export async function sprint() {
  assert.equal(release,'0.15.0')
  const rows=[]
  handoffs(rows)
  business(rows)
  continuity(rows)
  parallel(rows)
  await migration(rows)
  rows.push(...upgrades(original(runtime+'upgrade.json')))
  return rows
}

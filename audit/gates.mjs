import assert from 'node:assert/strict'
import {expected} from './package.mjs'

// Assessment of the frozen candidate. No prompt, exception or signed-off change
// outside the evidence set can grant approval through this report.
export function disposition(criteria,exceptions){
  assert.deepEqual(criteria.map(r=>r.id),Array.from({length:10},(_,i)=>'A'+String(i+1).padStart(2,'0')))
  assert.ok(criteria.every(c=>['合格','不合格','未検証'].includes(c.status)&&c.basis?.trim()))
  const failed=criteria.filter(c=>c.status==='不合格').map(c=>c.id)
  const unverified=criteria.filter(c=>c.status==='未検証').map(c=>c.id)
  const ids=new Set()
  for(const request of exceptions){
    assert.deepEqual(Object.keys(request).sort(),['criterion','reason','target'])
    assert.ok(criteria.some(c=>c.id===request.criterion&&c.status!=='合格'))
    assert.ok(!ids.has(request.criterion)&&request.target===expected&&typeof request.reason==='string'&&request.reason.trim())
    ids.add(request.criterion)
  }
  return {failed,unverified,excluded:[],pendingExceptions:[...ids],
    status:failed.length?'差し戻し':unverified.length?'保留':'人間の確認待ち',
    humanAcceptance:'未判定',publicationApproved:false}
}

export function assess(entries,{trace,quality,recovery,impact,regression,fix},exceptions=[]){
  const get=key=>JSON.parse(entries.get('evidence/'+key+'.json'))
  const controls=get('runtime-v15/governance'),live=get('runtime-v15/summary')
  const delivery=get('runtime-v15/delivery'),sprint=get('continuity-v12/summary')
  const portfolio=get('portfolio-v10/summary')
  assert.deepEqual(portfolio.total,quality.portfolio.total)
  assert.equal(portfolio.critical,quality.portfolio.critical)
  assert.equal(quality.portfolio.returned,15)
  assert.deepEqual(quality.portfolio.total,{pass:811,fail:672,pending:117})
  assert.equal(quality.portfolio.critical,125)
  assert.deepEqual(quality.portfolio.factory,{pass:114,fail:36,pending:50})
  assert.equal(quality.independentCount,null)
  assert.equal(quality.publicationApproved,false)
  assert.deepEqual(impact.field,{critical:null,overall:null,precision:null})
  assert.deepEqual(impact.series.map(r=>r.metTrials),[1,1,3])
  assert.equal(delivery.preservation.realVba,'unverified')
  assert.deepEqual([delivery.field.recorded,delivery.field.total,delivery.acceptance],[0,24,'pending'])
  assert.deepEqual([live.field.recorded,live.field.total,live.pilot.recorded,live.pilot.total,
    live.main.completed,live.main.planned,live.main.triggerTarget],[0,66,0,72,0,54000,null])
  assert.deepEqual([live.codex.negative.prevented,live.codex.negative.unauthorizedVersionChecksStarted],[0,6])
  assert.ok(!recovery.fieldVerified&&recovery.managed.lock.operatorCheckRequired&&recovery.managed.lock.noOpSucceeded)
  assert.ok(recovery.managed.rollbackRestored&&[recovery.managed,recovery.direct,recovery.fleet].every(c=>c.originalRestored))
  assert.deepEqual([fix.adopted,fix.existingRegression,fix.blocked,fix.fieldVerified],[false,44,6,false])
  for(const name of ['project','transfer','npm','maven']){
    const t=controls[name]
    assert.equal(t.allowed+t.denied+t.held,t.observations)
    assert.ok(t.allowed>0&&t.denied>0&&t.unauthorized===0)
  }
  assert.deepEqual(sprint.runs.differences,[])
  assert.equal(sprint.runs.keys,100000)
  assert.equal(sprint.runs.conflictOverwrites,0)
  assert.equal(trace.sprints.length,11)
  assert.equal(trace.linked,11)
  assert.equal(regression.lab.steps,11)
  const observations={
    A01:['未検証','案件切替18件の合成試験で許可5、拒否10、保留3。企業の実規約と人間による仕様決定が未確認。'],
    A02:['未検証','架空の旧番号4件を連携候補、旧番号なし1件を保留。過去の影響調査は修正前の公開課題で、正式指標に転用できない。'],
    A03:['未検証','10万件のモデル突合と復旧で未説明差異は0件。Java・Vue・DBでの現新比較と実移行は未実施。'],
    A04:['未検証','macOSのCodexで一覧と明示指定を確認。未信頼時は許可外の版表示を6回中0回阻止。代替制御、自然発動、6環境の受入が残る。'],
    A05:['未検証','模擬送信32件と導入54件で許可外の処理は0件。企業のプロキシや実端末での開始前停止は未検証。'],
    A06:['未検証','合成・静的検査は99項目。実Officeは0/24点で、実VBA・人間による全画面確認は未実施。'],
    A07:['未検証','モデル11題の逆引きと並行試験で競合上書き0件。実製品間12経路の引き継ぎ証跡がない。'],
    A08:['未検証','一時領域での更新・復帰・解除を再現。残存ロック時の診断に不備があり、別の修正候補だけを再試験。Windowsと管理端末は未確認。'],
    A09:['不合格','通常版15本に重大不合格125件。作成スキル単体は200件中114合格、36不合格、50未検証。改善案は未採用。'],
    A10:['合格','Sprint 0〜10のモデル成果物、残件、訂正、障害8例の検出と再試験、独立した再実行を確認。モデルの再現と一覧整備に限る。']
  }
  const criteria=trace.criteria.map(({id,owner,next})=>({id,status:observations[id][0],basis:observations[id][1],owner,next}))
  const result=disposition(criteria,exceptions)
  const requirements=trace.requirements.map(({id,criteria:refs})=>{
    const open=refs.filter(c=>result.unverified.includes(c)||result.failed.includes(c))
    return {id,criteria:refs,open}
  })
  return {audit:'0.16.0',candidate:'0.15.0',sha256:expected,...result,criteria,requirements,
    coverage:{linked:trace.linked,total:requirements.length,closed:requirements.filter(r=>!r.open.length).length,
      modelStories:trace.sprints.length,localRegression:{planned:410,passed:410,repetitions:3},
      requiredRegression:null,fieldEvidence:live.field.recorded,fieldPlan:live.field.total,
      impact:impact.field,deliverables:{confirmed:0,required:delivery.field.total},triggerRate:null,falseTriggerRate:null,
      pilot:live.pilot,main:live.main},
    findings:[
      {id:'F01',criterion:'A09',status:'差し戻し',note:'通常版は重大不合格。匿名審査の結果と改善候補を分離し、既存の後退を解消してから再評価する。'},
      {id:'F02',criterion:'A04',status:'運用制約',note:'未信頼Hookだけでは防止できない。管理下の権限による停止を検証する。'},
      {id:'F03',criterion:'A08',status:'対象版で未修正',note:'ロックを見落とす診断と差分なし再適用を再現。別の候補で競合6件を停止し、既存44試験が通過。'},
      {id:'F04',criterion:'A09',status:'説明済み差分',note:'旧採点器と現採点器の自己ハッシュが異なる。集計値を含む残りの項目は一致。'},
      {id:'F05',criterion:'A02',status:'別途実測',note:'第2候補が公開課題で3回とも目標達成。現在の実装と未知の課題で再試験する。'}
    ]}
}

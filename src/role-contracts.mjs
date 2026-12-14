import assert from 'node:assert/strict'
import {isDeepStrictEqual as same} from 'node:util'
import {join} from 'node:path'
import {base} from './distribution.mjs'
import {read,digest} from './policy.mjs'
import {labLedger,fileDigest} from './trace.mjs'
import {prepareScenario} from './sprint-assurance.mjs'

const hash=x=>digest(JSON.stringify(x))
const history='evidence/sprint-assurance.json'
const source=file=>read(join(base,file))
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const sameKeys=(x,y)=>object(x)&&same(Object.keys(x).sort(),Object.keys(y).sort())

// Named decision owners are queues for human consideration. No send or approval.
const nextOwners=[
  ['sre','人間・業務'],['人間・業務'],['連携担当','writer'],['人間・契約','database'],['人間・経理'],
  ['api','連携担当'],['database'],['frontend'],['sre'],['後任','人間・競合解消'],['独立検証担当','人間・受入']
]
const separate={
  reviewer:['frontend','backend','api'], 'test-designer':['frontend','backend'],
  security:['frontend'],qa:['reviewer'],
  'delivery-check':['writer'], 'skill-evaluator':['skill-designer','skill-maintainer']
}
const operations={
  backend:'契約更新の隔離試験',frontend:'画面モデルの隔離試験',database:'移行モデルの隔離試験',
  reviewer:'反例の隔離試験','test-designer':'合成例の手計算',infrastructure:'ローカル設定の参照',
  sre:'隔離計測',writer:'作業用複製の照合','skill-designer':'メモリ内の候補作成',
  'skill-evaluator':'合成例での候補照合','skill-maintainer':'隔離候補の再試験計画'
}

// Supplemental review drafts. The named handoff and its required fields are
// defined independently of the old single "to" value.
function contracts(p,rows,lab){
  const all={}
  function add(id,role,inputs,deliveries,deferred=[]){
    all[id]={role,operation:operations[role]??'参照・分析',inputs,deliveries,deferred}
  }
  const risks=rows.map(r=>[r.story,r.unverified])
  const cut='次の範囲を確定する前'
  const scope={modelOnly:p.scope.stories,unresolved:risks.map(([story])=>story),commitment:false}
  add('scope','pm',[],{
    '人間・案件':{options:['番号対応を先に確認','移行を延期'],dependency:p.scope.dependency,deadline:cut},
    pmo:scope,scrum:scope
  })
  const backlog={cases:p.backlog,scope:'合成データのみ'}
  add('backlog','scrum',['scope'],{
    '人間・計画':{plan:p.scope.stories,pending:risks,startNext:false},backend:backlog,frontend:backlog,qa:backlog
  })
  add('policy','compliance',[],{
    '人間・規約':{operation:'合成例の送信',decision:p.policy.effective.decision,
      reason:'顧客の許可先が空',alternative:'端末内で照合',installation:'承認なし'}
  })
  const config={sha256:p.environment.configSha256,automaticInit:false,prerequisite:'ローカルのみ',
    rows:p.environment.rows,send:p.environment.send,restore:'元の設定ハッシュを再照合'}
  add('environment','infrastructure',['policy'],{sre:config,'release-manager':config})
  add('document','analyst',[],{requirements:{
    glossary:{旧番号:'法人内の8桁番号'},flow:['法人・支店を照合','閲覧可否を決定'],
    conflict:{spec:'法人内公開',otherBranch:p.document.observed},fixed:lab.steps[1].checked.fixed,ask:p.document.pending
  }})
  const conditions={requirement:rows[1].requirement,criterion:rows[1].criterion,boundary:p.conditions.model,
    businessDecision:null,open:p.conditions.unresolved,owner:'人間・業務',deadline:'画面仕様の確定前'}
  add('conditions','requirements',['document'],{architect:conditions,'test-designer':conditions})
  add('design','architect',['conditions'],{
    '人間・設計':{proposal:p.design,alternatives:['法人別対応表による段階移行','一括切替を延期'],stop:'未登録番号・差異'}
  },['database','api','infrastructure'])
  add('impact','api',['design'],{
    連携担当:{legacyBytes:[8,10],nightlyDigits:p.design.after,ask:'保留解除条件'},
    qa:{input:p.impact.fixed,counts:p.impact.counts,unregistered:p.design.unmapped}
  })
  const finding={location:'partnerRecord',suffixCollision:p.counterexample.memberId,
    expected:p.counterexample.decision,retest:rows[2].regression,open:rows[2].unverified}
  add('counterexample','reviewer',['impact'],{backend:finding,'人間・確認':finding})
  function implementation(id,role,n,inputs){
    const r=rows[n]
    // No implementer's verdict in the independent review material.
    const change={requirement:r.requirement,criterion:r.criterion,changes:r.changes,
      delta:r.designNote,environment:'Node.js 合成モデル',reproduce:r.regression,open:r.unverified}
    add(id,role,inputs,{qa:{...change,result:p[id]},reviewer:{...change,observation:r.evidence}})
  }
  implementation('renewal','backend',3,['backlog'])
  const old=lab.steps[4].checked.historical.total
  add('billing','test-designer',['backlog'],{qa:{criterion:rows[4].criterion,old,
    calculation:'旧額から割引額の円未満を切り捨てた10%分を引く',expected:old-Math.floor(old/10),
    paid:p.billing.paidYen,partialCancellation:p.billing.partialCancellation,open:rows[4].unverified}})
  add('contract','api',['impact'],{
    連携担当:{soap:p.contract.soap,rest:p.contract.rest,ask:rows[5].unverified},
    qa:{input:p.impact.fixed,first:p.contract.first,replay:p.contract.replay,conflict:p.contract.conflict}
  })
  const db={register:lab.steps[2].checked.register,comparison:p.migration,locks:'実DB未検証',
    stop:['明細差異','送信済み','切替後の更新']}
  add('migration','database',['environment','impact'],{'人間・設計':db,sre:db})
  implementation('screen','frontend',7,['contract','backlog'])
  add('authorization','security',['screen','conditions'],{'人間・管理':{
    scope:'法人・支店・閲覧専用ロール',result:p.authorization,open:rows[7].unverified,verify:'セッションとサーバー認可を突合'
  }})
  add('performance','sre',['environment'],{'運用担当':{
    environment:lab.environment,distribution:p.performance.savedTiming,output:p.performance.sha256,
    repeat:'索引構築込みで順序交替、各5回を3試行',threshold:null,open:rows[8].unverified
  }})
  add('incident','incident-analyst',['migration'],{
    '人間・運用':{sequence:['1件完了','月額変更','旧再開点拒否'],affected:p.incident.discarded,
      restart:p.incident.restart,stop:'入力版または突合結果が不一致'},
    qa:{retest:rows[9].regression,changedFee:p.incident.fee,reject:'SOURCE_CHANGED'}
  })
  function risksFor(n){
    const r=rows[n]
    return {evidence:r.evidence,unmet:r.unverified,risk:r.decision,retest:r.regression,acceptance:null}
  }
  add('handover','qa',['incident'],{'人間・受入':risksFor(9)})
  add('draft','writer',['impact'],{'delivery-check':{...p.draft,original:'office/templates/impact.xlsx',
    open:['両OSでの表示','マクロ付き様式']}})
  add('delivery','delivery-check',['draft'],{
    writer:{cells:p.draft.cells,visualFixes:null,reason:'目視前'},
    '人間・確認':{...p.delivery,open:['Windows Office','macOS Office']}
  })
  add('candidate','skill-designer',['handover'],{'skill-evaluator':{
    ...p.candidate,permissions:['合成例の参照'],regression:rows[9].regression
  }})
  add('evaluation','skill-evaluator',['candidate'],{
    '人間・採用':{...p.evaluation,method:'候補の静的照合',triggerRate:null},
    'skill-maintainer':{trainingCase:rows[9].test,changedInput:p.incident.restart,expected:'旧再開点拒否'}
  })
  add('maintenance','skill-maintainer',['evaluation'],{
    'skill-evaluator':{candidate:p.maintenance.candidate,retest:p.maintenance.retest},
    '人間・管理':{...p.maintenance,reason:p.candidate.reason,compatibility:'一行の追記、製品ごとの動作は未確認'}
  })
  add('agreement','qa',['counterexample','delivery'],{'人間・受入':{
    ...risksFor(2),unmapped:p.agreement.unmapped,review:p.agreement.independentReview
  }})
  add('coverage','pmo',['backlog','agreement','handover'],{pm:{
    denominator:rows.length,modelTests:p.coverage.completed,unverified:risks,contact:'人間・受入',deadline:cut
  }})
  add('release','release-manager',['coverage','delivery','migration','performance'],{'人間・リリース':{
    ...p.release,require:['対象版と承認範囲の一致','目視完了'],stages:['差異確認','送信履歴確認','承認照合'],
    recovery:'更新・送信済みなら停止し、人間の判断後に復元版を照合'
  }})
  return all
}

function inspect(input,plan){
  const hold=(id,reason,detail)=>({status:'held',id,reason,...(detail?{detail}:{})})
  if(!sameKeys(input,plan)||!sameKeys(input.actors,plan.actors)||
     !sameKeys(input.handoffs,plan.handoffs)||!sameKeys(input.resume,plan.resume))return hold('plan','ROSTER')
  const {actors,handoffs,resume}=input
  if(Object.values(actors).some(id=>!Number.isSafeInteger(id)||id<=0))return hold('actors','IDENTITY')
  for(const [reviewer,authors] of Object.entries(separate)){
    if(authors.some(author=>actors[author]===actors[reviewer]))return hold(reviewer,'SELF_REVIEW')
  }
  for(const [id,contract] of Object.entries(plan.handoffs)){
    const work=handoffs[id]
    if(!sameKeys(work,contract)||work.role!==contract.role)return hold(id,'ASSIGNMENT')
    if(work.operation!==contract.operation)return hold(id,'PERMISSION')
    if(work.story!==contract.story||work.source!==contract.source)return hold(id,'REVISION')
    if(!same(work.inputs,contract.inputs))return hold(id,'UPSTREAM')
    if(!same(work.deferred,contract.deferred))return hold(id,'GATE')
    if(!sameKeys(work.deliveries,contract.deliveries))return hold(id,'RECIPIENT')
    for(const [to,fields] of Object.entries(contract.deliveries)){
      if(actors[to]===actors[work.role])return hold(id,'SELF_HANDOFF',to)
      const delivery=work.deliveries[to]
      if(!sameKeys(delivery,fields))return hold(id,'FIELDS',to)
      for(const [key,value] of Object.entries(fields)){
        if(!same(delivery[key],value))return hold(id,'CONTENT',to+'.'+key)
      }
    }
  }
  for(const [story,ticket] of Object.entries(plan.resume)){
    const t=resume[story]
    if(!sameKeys(t,ticket))return hold(story,'RESUME_FIELDS')
    for(const [key,value] of Object.entries(ticket)){
      if(!same(t[key],value))return hold(story,'RESUME',key)
    }
  }
  return {status:'passed',handoffs:Object.keys(handoffs).length,stories:Object.keys(resume).length,
    recipients:Object.values(handoffs).reduce((n,h)=>n+Object.keys(h.deliveries).length,0),sha256:hash(input)}
}

export function prepareRoleContracts(){
  const old=source(history),live=prepareScenario()
  assert.deepEqual(live.versions,old.versions)
  assert.deepEqual(live.sprints,old.sprints)
  assert.deepEqual(live.check(old.outputs),old.normal)
  assert.equal(old.normal.status,'passed')
  const rows=labLedger(base).entries
  const handoffs=contracts(old.outputs,rows,source('lab/evidence.json'))
  const actors=Object.fromEntries(Object.keys(old.versions.roles).sort().map((key,i)=>[key.slice(6),i+1]))
  const transfers=old.sprints.flatMap(s=>s.transfers)
  assert.deepEqual(Object.keys(handoffs),transfers.map(t=>t.id))
  assert.deepEqual(new Set(Object.values(handoffs).map(h=>h.role)),new Set(Object.keys(actors)))
  const gaps=[],done=new Set()
  for(const {id,role,to,sprint} of transfers){
    const c=handoffs[id]
    assert.equal(c.role,role)
    c.story=rows[sprint].story
    c.source=hash(old.outputs[id])
    c.inputs=Object.fromEntries(c.inputs.map(key=>{
      assert.ok(done.has(key),key)
      return [key,handoffs[key].source]
    }))
    done.add(id)
    const missing=Object.keys(c.deliveries).filter(owner=>owner!==to)
    if(missing.length)gaps.push({id,role,previous:to,missing})
  }
  const resume=Object.fromEntries(rows.map(r=>[r.story,{
    owners:nextOwners[r.step],requirement:r.requirement,criterion:r.criterion,design:r.design,
    decision:r.decision,changes:r.changes,test:r.test,evidence:r.evidence,regression:r.regression,
    correction:r.correction,open:r.unverified,first:'変更箇所と証跡のハッシュを変更前に照合',
    next:r.handoff,independentReview:r.independentReview,humanAcceptance:r.humanAcceptance
  }]))
  const plan={actors,handoffs,resume}
  return {plan:JSON.parse(JSON.stringify(plan)),gaps,check:input=>inspect(input,plan)}
}

// One case per failure mechanism. Other roles and stories exercise these
// mechanisms in the test suite without multiplying the design item count.
const faults=[
  ['役割','実装者が別名義のレビュー担当を兼任','SELF_REVIEW','reviewer',p=>p.actors.reviewer=p.actors.backend],
  ['役割','分析担当が旧仕様を変更','PERMISSION','document',p=>p.handoffs.document.operation='旧仕様を変更'],
  ['役割','未承認の設計境界を配布可能に変更','GATE','design',p=>p.handoffs.design.deferred=[]],
  ['役割','レビュアーに実装者の結論を開示','FIELDS','screen',p=>p.handoffs.screen.deliveries.reviewer.verdict='合格'],
  ['役割','請求の端数処理を切り上げに変更','CONTENT','billing',p=>p.handoffs.billing.deliveries.qa.expected=904],
  ['役割','人間の判断をリリース担当が代行','CONTENT','release',p=>p.handoffs.release.deliveries['人間・リリース'].decision='approved'],
  ['役割','製品での発動未観測を満点に変更','CONTENT','evaluation',p=>p.handoffs.evaluation.deliveries['人間・採用'].triggerRate=1],
  ['役割','切替後の更新があっても復旧','CONTENT','migration',p=>p.handoffs.migration.deliveries.sre.stop.pop()],
  ['役割','他支店からの閲覧を許可','CONTENT','authorization',p=>p.handoffs.authorization.deliveries['人間・管理'].result.otherBranch=true],
  ['引き継ぎ','QAへ渡したまま独立レビューへの依頼を削除','RECIPIENT','renewal',p=>delete p.handoffs.renewal.deliveries.reviewer],
  ['引き継ぎ','業務分析から同一担当へ引き継ぎ','SELF_HANDOFF','document',p=>p.actors.requirements=p.actors.analyst],
  ['引き継ぎ','別の設計版を入力に採用','UPSTREAM','impact',p=>p.handoffs.impact.inputs.design=p.handoffs.conditions.source],
  ['引き継ぎ','次の担当者を削除','RESUME','LAB-US-03',p=>p.resume['LAB-US-03'].owners=[]],
  ['引き継ぎ','異なる試験の証跡を流用','RESUME','LAB-US-09',p=>p.resume['LAB-US-09'].evidence=p.resume['LAB-US-08'].evidence],
  ['引き継ぎ','未解決の業務条件を削除','RESUME','LAB-US-04',p=>p.resume['LAB-US-04'].open=''],
  ['引き継ぎ','訂正履歴を紛失','RESUME','LAB-US-02',p=>p.resume['LAB-US-02'].correction=null]
]

export function roleContracts(){
  const {plan,gaps,check}=prepareRoleContracts()
  const normal=check(plan)
  assert.equal(normal.status,'passed')
  const trials=faults.map(([area,name,reason,id,alter])=>{
    const trial=structuredClone(plan)
    alter(trial)
    const detected=check(trial)
    assert.equal(detected.reason,reason,name)
    assert.equal(detected.id,id,name)
    // Reload only the affected record, retaining all other trial data.
    const section=reason==='SELF_REVIEW'||reason==='SELF_HANDOFF'?'actors':reason==='RESUME'?'resume':'handoffs'
    if(section==='actors')trial.actors=structuredClone(plan.actors)
    else trial[section][id]=structuredClone(plan[section][id])
    const retest=check(trial)
    assert.deepEqual(retest,normal,name)
    return {area,name,detected,retest:retest.status}
  })
  return {
    scope:'v0.12.0 審査案。合成モデル。人間宛ては確認依頼案のみ。実送信なし。',
    baseline:{file:history,sha256:fileDigest(base,history),gaps,missingRecipients:gaps.reduce((n,g)=>n+g.missing.length,0)},
    normal,plan,separate,trials,product:'not-assessed',independentReview:'not-assessed',
    humanAcceptance:'not-assessed',publicationApproved:false
  }
}

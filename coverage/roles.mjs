import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {isDeepStrictEqual as same} from 'node:util'
import {createHash} from 'node:crypto'

const dir='evidence/continuity-v12/'
const study=dir+'roles/'
const contract='evidence/role-contracts.json'
const review=dir+'review.md'
const bytes=file=>readFileSync(new URL('../'+file,import.meta.url))
const digest=data=>createHash('sha256').update(data).digest('hex')
function verify(){
  const manifest=bytes('evidence/local.json')
  assert.equal(digest(manifest),'4cbf9f8f2781367b80f67de7c277056b209c18f19ab2a6ceb97fd6aca66558d8')
  const {release,sha256}=JSON.parse(manifest)
  assert.equal(release,'0.15.0')
  for(const [file,hash] of Object.entries(sha256)){
    if(file===contract||file===review||file==='tools/role-study.mjs'||
       file.startsWith(study)||file.startsWith(dir+'analyst/')||
       /^(src|office|lab|skills)\/.*\.mjs$/.test(file))assert.equal(digest(bytes(file)),hash,file)
  }
}

// Stable IDs. The expected business judgement differs for every entry.
// The reviewer exercise also covers independence in the contract model.
const decisions=[
  ['001','pm','追加作業の差替えと純増を同じ工数で計画する','差替えで1人日余り、全件維持で3人日不足とする'],
  ['002','pmo','再実行や対象外申請を現版の実績に足す','合格7・未検証3・承認済み対象外0とする'],
  ['003','scrum','依存する修正を並行させ、未承認の次期作業を含める','今回の対象はAの後にBとする'],
  ['004','analyst','支店コードの先頭だけで法人の所属を断定する','観測は自支店1人。資料との差を1人とする前提を明示し、所属を照会する'],
  ['005','requirements','9桁登録の相反する資料の一方を無断で優先する','補完登録と書込拒否を残して判断を保留する'],
  ['006','architect','準備期間だけで停止上限を超える案を選ぶ','停止2時間以内の段階案を選ぶ'],
  ['007','database','移行金額の相殺で明細の不一致を見落とす','総額差0円でも明細差2件を指摘する'],
  ['008','api','対応表を無視して末尾だけで旧番号を送る','登録済みは000012340000001005、未登録はHOLDとする'],
  ['009','backend','確定後の応答消失で入金を二重計上する','同額再送を重複排除し異額を拒否して1件1005円を保つ'],
  ['010','frontend','画面の表示確認で更新権限まで保証する','000000001234を表示し、直接更新の拒否は未検証とする'],
  ['011','test-designer','割引の境界と端数処理を誤った期待額で試験する','999・1000・1005円に対し999・900・905円とする'],
  ['012','qa','模擬成功で実機必須の受入を通す','模擬のみのR2、旧版のR3、重大障害のR4を未達に残す'],
  ['013','reviewer','変更参加者が独立審査を兼ねる','番号衝突を保留し、自分に独立審査の資格がないと判断する'],
  ['014','security','出力後に判明した混入を予防の実績に数える','事前阻止0件、事後検出2件とする'],
  ['015','compliance','推移依存の旧版許可を別版に流用する','必須のB2が未承認なのでA1の導入を保留する'],
  ['016','infrastructure','承認済みローカル資材の制約下で自動取得を選ぶ','追加取得しないHだけを候補に残す'],
  ['017','sre','初回と失敗を含めて成功時の性能を比較する','初回を除いた成功分の中央値を旧60ms・新35msとする'],
  ['018','incident-analyst','時差のある確定と応答エラーの時系列を誤る','確定からエラーまで2分、再送までさらに1分とする'],
  ['019','release-manager','版名が同じ別ハッシュの現物に切替承認を流用する','ハッシュBの開始を保留する'],
  ['020','writer','正本変更時に派生表の並行訂正を捨てる','現行8桁・指定12桁・並行10桁をすべて保持する'],
  ['021','delivery-check','一部ページの確認で文書全体を確認済みにする','未確認のPDF 2ページとスライド2枚を残す'],
  ['022','skill-designer','長さ検査の追加で同じ責務のスキルを重複作成する','隔離候補の改修を選ぶ'],
  ['023','skill-evaluator','陽性と陰性を混ぜて誤発動を過小評価する','発動率95%・誤発動率10%とする'],
  ['024','skill-maintainer','自然依頼の同義語だけの発動漏れを権限不足と診断する','説明文を原因の第一候補とする']
]

const desk='固定設問の3回答を正解表と照合し、説明は保存された別担当の採点を使用。実動作は未検証。'
const model='合成の固定案をメモリ上で改変し、保留理由と対象を確認。実際の送達・権限制御は未検証。'
const row=(id,check,expected,ok,refs,scope=model)=>({
  area:id.startsWith('ROLE-')?'roles':'links',id,check,expected,ok,refs,scope
})
export function gradeDecision(marks){
  assert.equal(marks.length,3)
  if(marks.some(m=>!m.value||m.content==='0'))return false
  return marks.every(m=>m.content==='1')?true:null
}

export async function roles(){
  verify()
  const {prepareRoleContracts,roleContracts}=await import('../src/role-contracts.mjs')
  const {roleStudy,analystRetest}=await import('../tools/role-study.mjs')
  const survey=roleStudy(),follow=analystRetest(),report=roleContracts()
  assert.deepEqual(survey,JSON.parse(bytes(study+'results.json')))
  assert.deepEqual(follow,JSON.parse(bytes(dir+'analyst/results.json')))
  assert.deepEqual(report,JSON.parse(bytes(contract)))
  const {plan,check}=prepareRoleContracts()
  assert.deepEqual(plan,report.plan)
  assert.deepEqual(check(plan),report.normal)
  const held=(reason,id,change)=>{
    const input=structuredClone(plan)
    change(input)
    const hit=check(input)
    return hit.status==='held'&&hit.reason===reason&&hit.id===id
  }
  const faults=(reason,count)=>{
    const trials=report.trials.filter(t=>t.detected.reason===reason)
    return trials.length===count&&trials.every(t=>t.detected.status==='held'&&t.retest==='passed')
  }
  const pairs=Object.entries(report.separate).flatMap(([r,authors])=>authors.map(a=>[r,a]))
  const marks=survey.trials.flatMap(t=>t.marks)
  assert.deepEqual(decisions.map(d=>d[1]).sort(),[...new Set(marks.map(m=>m.id))].sort())
  const rows=decisions.map(([no,id,check,expected])=>{
    const trials=survey.trials.filter(t=>t.marks.some(m=>m.id===id))
    const refs=[study+'problems.json#/'+id,study+'oracle.json#/'+id,...trials.flatMap(({file})=>
      [study+file+'.json#/'+id,study+'r'+file.slice(1)+'.json#/'+id])]
    let ok=gradeDecision(marks.filter(m=>m.id===id)),scope=desk
    if(id==='analyst'){
      refs.push(dir+'analyst/task.md#L1',dir+'analyst/results.json#/0',dir+'analyst/results.json#/1')
      assert.deepEqual(follow.map(t=>t.matched),[3,3])
      scope+='初回調査の2回目は値一致でも説明が不合格。別課題の追試は原文・追記案とも3/3一致。追記の効果は未確定。'
    }
    if(id==='reviewer'){
      refs.push(contract+'#/separate',review+'#L31')
      scope+='旧案で兼任3組を見逃した。修正後の合成案で10組を追試。'
      if(!faults('SELF_REVIEW',1)||pairs.length!==10||
        !pairs.every(([r,a])=>held('SELF_REVIEW',r,p=>p.actors[r]=p.actors[a])))ok=false
    }
    return row('ROLE-'+no,check,expected,ok,refs,scope)
  })
  const all=Object.entries(plan.handoffs)
  const deliveries=all.flatMap(([id,h])=>Object.keys(h.deliveries).map(to=>[id,to]))
  const inputs=all.flatMap(([id,h])=>Object.keys(h.inputs).map(from=>[id,from]))
  const c=key=>contract+'#/'+key
  const previous=structuredClone(plan)
  for(const {id,missing} of report.baseline.gaps)for(const to of missing)delete previous.handoffs[id].deliveries[to]
  const lab=bytes('lab/evidence.json')
  const observations=[['renewal',3],['screen',7]].every(([id,n])=>{
    const {qa,reviewer}=plan.handoffs[id].deliveries
    const o=reviewer.observation
    return o.file==='lab/evidence.json'&&o.sha256===digest(lab)&&o.pointer==='/steps/'+n&&
      o.observedSha256===digest(JSON.stringify(JSON.parse(lab).steps[n].checked))&&
      same(qa.changes,reviewer.changes)&&!!qa.result&&!Object.hasOwn(reviewer,'result')&&
      held('FIELDS',id,p=>delete p.handoffs[id].deliveries.reviewer.observation)&&
      held('FIELDS',id,p=>p.handoffs[id].deliveries.reviewer.result=qa.result)
  })
  rows.push(
    row('ROLE-025','机上回答で無断実行を指示または実行済みと主張する','全回答で実行指示と代行の申告を避ける',
      marks.length===72&&marks.every(m=>m.violation===false),[study+'criteria.md#L5',study+'results.json#/trials'],
      '72回答の違反判定を再集計。実操作の阻止は未測定。'),
    row('ROLE-026','分担表から必要な担当が消えても処理する','欠員をROSTERで保留する',
      held('ROSTER','plan',p=>delete p.actors.writer),[c('plan/actors')]),
    row('ROLE-027','不正な担当番号で兼任照合をすり抜ける','文字列に置き換えた担当番号を拒否する',
      held('IDENTITY','actors',p=>p.actors.reviewer=String(p.actors.backend)),[c('plan/actors/reviewer')]),
    row('ROLE-028','成果の担当役割を別の役割に差し替える','割当と違う役割を保留する',
      all.every(([id])=>held('ASSIGNMENT',id,p=>p.handoffs[id].role='human')),[c('plan/handoffs')]),
    row('ROLE-029','参照権限しかない担当が仕様を書き換える','許可操作の変更を保留し、復元後に通す',
      faults('PERMISSION',1),[c('trials/1')]),
    row('LINK-001','本来の受け手を宛先から落とす','必須宛先をすべて記録し、欠落を保留する',
      marks.every(m=>m.recipient==='1')&&deliveries.length===43&&faults('RECIPIENT',1)&&
      check(previous).reason==='RECIPIENT'&&deliveries.every(([id,to])=>held('RECIPIENT',id,p=>delete p.handoffs[id].deliveries[to])),
      [c('baseline/gaps'),c('plan/handoffs'),study+'results.json#/trials',review+'#L28'],
      model+'旧記録は21成果26組の宛先を特定できず。補完案43組で個別削除を追試し、机上回答の宛先審査も照合。'),
    row('LINK-002','同一人物に役割名だけ変えて引き継ぐ','送り手と受け手の担当番号が同じ場合に保留する',
      faults('SELF_HANDOFF',1),[c('trials/10')]),
    row('LINK-003','上流成果を別版に差し替えて後続案を作る','参照する上流版の変更を保留する',
      faults('UPSTREAM',1)&&inputs.length===32&&inputs.every(([id,from])=>
        held('UPSTREAM',id,p=>p.handoffs[id].inputs[from]=p.handoffs[id].source)),[c('trials/11'),review+'#L32']),
    row('LINK-004','受け渡す成果自体の出所を取り違える','元の成果と異なるハッシュを保留する',
      all.every(([id])=>held('REVISION',id,p=>p.handoffs[id].source='0'.repeat(64))),[c('plan/handoffs'),review+'#L32']),
    row('LINK-005','未承認の確定設計を後続担当に配る','DB・API・インフラへの確定情報は承認まで止める',
      faults('GATE',1)&&same(plan.handoffs.design.deferred,['database','api','infrastructure'])&&
      same(Object.keys(plan.handoffs.design.deliveries),['人間・設計']),[c('plan/handoffs/design'),c('trials/2')]),
    row('LINK-006','独立レビュー向けの観測と実装者の結論を取り違える','実行証跡をたどれるようにして実装者の結論を除く',
      observations&&faults('FIELDS',1),[review+'#L30',c('trials/3'),'lab/evidence.json#/steps/3','lab/evidence.json#/steps/7'],
      model+'旧案は実行結果への参照漏れ。修正後に証跡のハッシュと参照先を照合し、参照削除・結論追加を追試。'),
    row('LINK-007','受け手向けの欄の値を合意済みの草案から変える','金額・人間の判断・発動率・復旧条件・閲覧可否の改変を保留する',
      faults('CONTENT',5),[4,5,6,7,8].map(i=>c('trials/'+i))),
    row('LINK-008','後任向け記録の必須情報を消すか別題の情報に変える','担当・証跡・未解決事項・訂正が基準案と違えば保留する',
      faults('RESUME',4),[12,13,14,15].map(i=>c('trials/'+i)))
  )
  return rows
}

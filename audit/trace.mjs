// The left side comes from the requirements in the frozen archive.
// The assignments on the right are reviewed links, not automatic test-name matching.
import assert from 'node:assert/strict'
import {sha,verifyIndex,expected} from './package.mjs'
import {checkTests,saved as references} from './regression.mjs'

const links={
  A01:['R01 R03 R08','project-isolation story','src/project-isolation.mjs src/story.mjs','project-isolation isolation-audit story','governance story-replay','規約担当','管理下の案件で規約切替、仕様矛盾の人間判断、他案件の混入ゼロを再確認する。'],
  A02:['R02 R05','plan member-scale','lab/model.mjs lab/legacy/LegacyMembers.java lab/modern/Members.vue','lab search member-scale','lab-trace member-scale','会員業務・連携担当','旧番号検索と保留解除を確定し、同時採番・固定長・夜間帳票を実構成と人間確認済みの正解表で再試験する。'],
  A03:['R02 R05','migration-recovery plan','src/migration-recovery.mjs lab/model.mjs','migration-recovery migration-audit lab','sprint-review lab-trace','移行責任者','許可された隔離DBで設計差分と金額・権限・画面・API・ファイルを照合し、中断復旧と切り戻しを確認する。'],
  A04:['R04 R09','hook-coverage runtime','src/hook.mjs src/codex.mjs tools/field-coverage.mjs','runtime-review hook-coverage field-coverage','runtime-review governance','環境管理者','未信頼の負の試験を踏まえ、6環境で読込、代替制御、許否、設定無効・障害、製品併用、更新と復旧を観測する。'],
  A05:['R06 R08','install-check transfer-check','src/install-check.mjs src/transfer-check.mjs src/policy.mjs','transfer-audit install-audit governance','governance hook-assurance','情報管理・基盤担当','管理下の模擬宛先と実プロキシで、入力区分・秘匿・許可経路・直接依存と推移依存の処理開始を確認する。'],
  A06:['R07','preservation conflicts office-field','office/preservation.mjs office/conflicts.mjs office/field-review.mjs','delivery preservation office-field-audit render-review','delivery delivery-quality','文書担当','両OSのOfficeで実VBAを実行せず保全を確認し、印刷・全ページ・全スライドを人間が確認する。'],
  A07:['R03 R07 R08 R11','continuity parallel-work','src/trace.mjs src/continuity.mjs src/parallel-work.mjs','continuity-audit parallel-work field-coverage','continuity sprint-review lab-trace','レビュー責任者','製品間12経路の双方から再開し、単独と並行時の競合、長時間の訂正履歴と承認待ちを確認する。'],
  A08:['R09','deploy operations','src/distribution.mjs tools/deploy.mjs','distribution deploy-audit deploy','runtime-review','配布管理者','残存ロック時の診断を修正し、両OSの管理端末で3方式の再導入・更新・障害復元・旧版復帰・解除を確認する。'],
  A09:['R10 R11','skill-review assessment','skills/ai-se-skill-factory/SKILL.md src/factory.mjs src/portfolio.mjs','portfolio skill-review creator-comparison','comparison-v11 proposals','スキル設計・独立評価担当','通常版の重大不合格を修正し、非公開課題と同じ改善機会で各製品の3条件を再測定する。採用は人間が判断する。'],
  A10:['R01 R02 R10','sprint-assurance plan','src/sprint-assurance.mjs lab/run.mjs','sprint-assurance sprint-review lab','sprint-review lab-trace','スプリント責任者','モデルの再現を確認。各ストーリーに残る実構成・人間の確認事項は該当する受入試験で追跡する。']
}
const split=s=>s.split(' ')
const hash=o=>sha(JSON.stringify(o))
const number=i=>String(i).padStart(2,'0')
const parse=(entries,name)=>JSON.parse(entries.get(name))
function table(entries,path,letter,count){
  const rows=entries.get(path).toString().split(/\r?\n/).filter(s=>s.startsWith('| '+letter)&&/^\| [AR]\d+ /.test(s))
    .map(s=>s.slice(1,-1).split('|').map(x=>x.trim()))
  assert.deepEqual(rows.map(([id])=>id),Array.from({length:count},(_,i)=>letter+number(i+1)))
  assert.ok(rows.every(r=>r.length===3&&r.every(Boolean)))
  return rows
}
export function stories(entries,regression){
  const ledger=parse(entries,'evidence/lab-trace.json'),sample=parse(entries,'lab/evidence.json')
  const suite=parse(entries,'evidence/sprint-assurance.json')
  const saved=parse(entries,'evidence/continuity-v12/summary.json')
  const plan=parse(entries,'lab/stories.json')
  for(const rows of [ledger.entries,sample.steps,suite.sprints,saved.sprints])assert.equal(rows.length,11)
  assert.equal(hash(sample.steps),regression.lab.checked)
  assert.equal(sample.identicalNonTimingResults,3)
  assert.equal(regression.lab.trials,3)
  assert.equal(suite.faults.length,8)
  const idMap=new Set()
  const records=ledger.entries.map((entry,i)=>{
    const n=number(i),step=sample.steps[i],s=suite.sprints[i],after=saved.sprints[i]
    const spec=plan[entry.story]
    assert.deepEqual([entry.requirement,entry.story,entry.test,entry.criterion,entry.design],
      ['LAB-REQ-','LAB-US-','LAB-TC-','LAB-AC-','LAB-DD-'].map(prefix=>prefix+n))
    for(const record of [step,s,after]){
      assert.deepEqual([record.sprint,record.story,record.test,record.title],[i,entry.story,entry.test,entry.title])
    }
    assert.deepEqual([entry.step,step.requirement,entry.scope,entry.outcome],[i,entry.group,'model','passed'])
    assert.deepEqual(entry.projectRequirements,split(links[entry.group][0]))
    assert.deepEqual([entry.evidence.pointer,s.evidence],['/steps/'+i,'/steps/'+i])
    assert.deepEqual([entry.evidence.observedSha256,s.observed],[hash(step.checked),hash(step.checked)])
    assert.deepEqual([entry.unverified,entry.handoff,entry.correction],[after.open,after.next,after.correction])
    assert.deepEqual([entry.independentReview,entry.humanAcceptance,step.humanReview,after.humanAcceptance],
      ['not-assessed','not-assessed','未実施','pending'])
    assert.ok(entry.changes.length&&entry.related.length&&entry.regression.length)
    for(const ref of [...entry.changes,...entry.related,...entry.artifacts,entry.evidence])
      assert.equal(sha(entries.get(ref.file)),ref.sha256)
    assert.deepEqual(spec.regression,entry.regression)
    assert.deepEqual(after.regression,entry.regression)
    for(const [key,val] of Object.entries(spec.expected))
      assert.deepEqual(key.split('.').reduce((x,k)=>x[k],step.checked),val)
    const retests=entry.regression.map(code=>{
      const found=regression.cases.filter(t=>t.file==='test/lab.test.mjs'&&t.name.startsWith(code+' ')&&t.passed)
      assert.equal(found.length,1)
      assert.ok(entries.get(found[0].file).toString().split('\n')[found[0].line-1]?.startsWith("test('"+code+' '))
      idMap.add(code)
      return {code,line:found[0].line}
    })
    const issues=suite.faults.filter(f=>f.detected.sprint===i)
    assert.deepEqual(issues.map(f=>f.name),after.incidents.map(f=>f.name))
    for(const fault of issues){
      assert.equal(fault.detected.status,'held')
      assert.deepEqual(fault.retest,suite.normal)
    }
    return {sprint:i,story:step.story,title:step.title,test:step.test,criterion:entry.group,observation:s.observed,
      outputs:s.transfers.map(t=>t.id),artifacts:entry.artifacts.map(r=>r.file),correction:entry.correction,
      retests,incidents:after.incidents,unverified:after.open,next:after.next,
      originalIndependentReview:entry.independentReview,human:after.humanAcceptance}
  })
  assert.equal(idMap.size,12)
  assert.equal(records.flatMap(r=>r.incidents).length,8)
  return records
}
export function trace(entries,regression){
  const index=verifyIndex(entries)
  assert.equal(regression.target,expected)
  assert.equal(regression.rebuilt,expected)
  assert.equal(regression.unchanged,true)
  const testsHash=checkTests(regression.cases,index)
  for(const c of regression.cases)assert.ok(entries.get(c.file).toString().split('\n')[c.line-1]?.includes('test('))
  assert.deepEqual(Object.keys(regression.replayed).sort(),Object.keys(references).sort())
  for(const [cmd,name] of Object.entries(references)){
    const record='evidence/'+name+'.json'
    assert.deepEqual(regression.replayed[cmd],{record,sha256:index.sha256[record]})
  }
  assert.deepEqual(regression.rounds,[1,2,3].map(n=>({n,passed:410,testsHash})))
  const requirements=table(entries,'docs/requirements.md','R',11)
  const matrix=table(entries,'docs/acceptance.md','A',10)
  const sprints=stories(entries,regression)
  const path=p=>{assert.ok(index.sha256[p],p);return p}
  const criteria=matrix.map(([id,req,expectation])=>{
    const [mapped,design,source,tests,records,owner,next]=links[id]
    const requirements=split(mapped)
    assert.deepEqual(requirements,req.split('・'))
    const evidence=split(records).map(command=>{
      const r=regression.replayed[command]
      assert.equal(r.sha256,index.sha256[path(r.record)])
      return {command:'node tools/'+command+'.mjs',...r}
    })
    const files=split(tests).map(t=>{
      const file=path('test/'+t+'.test.mjs')
      const observed=regression.cases.filter(c=>c.file===file&&c.passed)
      assert.ok(observed.length)
      return {file,observed:observed.length}
    })
    return {id,requirements,expectation,design:split(design).map(k=>path('docs/'+k+'.md')),
      implementation:split(source).map(path),tests:files,evidence,
      ...(id==='A09'?{originalReview:path('evidence/portfolio-v10/summary.json'),independentReview:'audit/evidence/quality.json'}:{}),
      assignedSprints:sprints.filter(s=>s.criterion===id).map(s=>s.sprint),
      ...(id==='A10'?{reviewedSprints:sprints.map(s=>s.sprint)}:{}),owner,next}
  })
  const reverse=requirements.map(([id,description])=>{
    const linked=criteria.filter(c=>c.requirements.includes(id)).map(c=>c.id)
    assert.ok(linked.length)
    return {id,description,criteria:linked}
  })
  return {requirements:reverse,criteria,sprints,linked:reverse.length,scope:'合意要件と実装・回帰・保存記録の対応。実機での要件充足は未判定。'}
}

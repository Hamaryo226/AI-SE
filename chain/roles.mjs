// 0.16.36 の再検査。比較用の成果と経路だけを固定し、判定は毎回 0.16.35 に渡す。
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempDisposableSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {labLedger} from '../ridge/src/trace.mjs'
import {resume} from '../ridge/src/continuity.mjs'
import {routes,checkActors} from '../ridge/relay/routes.mjs'
import {review} from '../ridge/relay/review.mjs'
import {reconcile} from '../ridge/relay/delta.mjs'

const root=join(import.meta.dirname,'../ridge')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const bytes=data=>JSON.stringify(data,null,2)+'\n'
const save=(file,data)=>writeFileSync(file,bytes(data))
const read=name=>readFileSync(join(root,name))
const manifest=read('evidence/local.json')
assert.equal(sha(manifest),'bdd1b4cdfb2e07573d81564b69d5aaeb5f94731a6985756664dfee3c86a0bf4d')
const {sha256,release}=JSON.parse(manifest)
assert.equal(release,'0.16.35')
function source(name){
  const raw=read(name)
  assert.equal(sha(raw),sha256[name],name)
  return raw.toString('utf8')
}
const json=name=>JSON.parse(source(name))
const dir=join(root,'examples/story'),history=join(dir,'history.json')
const memo='relay/examples/checkpoint.json'
const context=[dir,history,join(root,memo),sha256[memo]]
function refused(action,reason){
  try{action();return false}
  catch(error){if(error.message!==reason)throw error;return true}
}

// 各成果の送付先と依存は機械の出力とは別に指定。設計の承認待ち宛先は末尾で追加。
const artifacts=[
  ['scope','pm','human-project pmo scrum'],
  ['backlog','scrum','human-plan backend frontend qa','scope'],
  ['policy','compliance','human-policy'],
  ['environment','infrastructure','sre release-manager','policy'],
  ['document','analyst','requirements'],
  ['conditions','requirements','architect test-designer','document'],
  ['design','architect','human-design','conditions'],
  ['impact','api','human-integration qa','design'],
  ['counterexample','reviewer','backend human-check frontend','impact'],
  ['renewal','backend','qa reviewer','backlog'],
  ['billing','test-designer','qa','backlog'],
  ['contract','api','human-integration qa','impact'],
  ['migration','database','human-design sre','environment impact'],
  ['screen','frontend','qa reviewer','contract backlog'],
  ['authorization','security','human-admin','screen conditions'],
  ['performance','sre','human-operations','environment'],
  ['incident','incident-analyst','human-operations-lead qa','migration'],
  ['handover','qa','human-acceptance','incident'],
  ['draft','writer','delivery-check','impact'],
  ['delivery','delivery-check','writer human-check','draft'],
  ['candidate','skill-designer','skill-evaluator','handover'],
  ['evaluation','skill-evaluator','human-adoption skill-maintainer','candidate'],
  ['maintenance','skill-maintainer','skill-evaluator human-skill-admin','evaluation'],
  ['agreement','qa','human-acceptance','counterexample delivery'],
  ['coverage','pmo','pm','backlog agreement handover'],
  ['release','release-manager','human-release','coverage delivery migration performance']
].map(([id,from,to,needs])=>({id,from,to:to.split(' '),needs:needs?.toUpperCase().split(' ')??[],
  pending:from==='architect'?['database','api','infrastructure']:[]}))
const actors=names=>Object.fromEntries(names.map(role=>[role,'chain-'+role]))
const participants=c=>[c.from,...c.to,...c.pending]
const unique=list=>new Set(list).size
const separate=[
  ['reviewer','backend'],['reviewer','frontend'],['reviewer','api'],['qa','reviewer'],
  ['security','frontend'],['security','backend'],['test-designer','backend'],['test-designer','frontend'],
  ['delivery-check','writer'],['skill-evaluator','skill-designer'],['skill-evaluator','skill-maintainer']
]

function identities(add){
  const full=actors(artifacts.flatMap(participants))
  assert.equal(checkActors(full),true)
  const pairs=separate.map(([a,b])=>({a,b,held:refused(()=>checkActors({...full,[b]:full[a]}),
    '独立担当者の重複 '+a+' '+b)}))
  add('ROLE-013','独立性のみ。全役割の仮IDから独立確認者と関係者の11組を1組ずつ兼任にして checkActors の拒否理由を照合。',pairs.length===11&&pairs.every(p=>p.held),{pairs})
  const missing=Object.keys(full).filter(role=>{
    const copy={...full}
    delete copy[role]
    return refused(()=>checkActors(copy),'担当者一覧が不正です')
  })
  add('ROLE-026','全役割を含む担当表から専門24欄と人間13欄を1欄ずつ消し、担当者一覧のエラーを確認。',missing.length===37&&missing.filter(k=>k.startsWith('human-')).length===13,{missing})
  const invalid=[1,'1','00',null,false,{},[],'','AA','r_1','qa-2 ','a'.repeat(41)].map(value=>({
    value,held:refused(()=>checkActors({...full,reviewer:value}),'担当者IDが不正です reviewer')
  }))
  const valid=['r','r'+'0'.repeat(39)].map(value=>checkActors({...full,reviewer:value}))
  const duplicate=refused(()=>checkActors({...full,reviewer:String(full.backend)}),'独立担当者の重複 reviewer backend')
  add('ROLE-027','担当IDの長さの境界と型・形式を試し、実装者と同じ文字列IDのレビューを拒否することを確認。',invalid.every(t=>t.held)&&valid.every(Boolean)&&duplicate,{invalid,valid,duplicate})
  const self=[]
  for(const c of artifacts){
    const {id,from}=c,one=actors(participants(c))
    assert.equal(checkActors(one,[from]),true)
    for(const to of [...c.to,...c.pending]){
      const pair=separate.find(p=>p.includes(from)&&p.includes(to))
      const reason=pair?'独立担当者の重複 '+pair.join(' '):to.startsWith('human-')?
        '人間の確認先と専門役割の兼任 '+from:'自己引き継ぎ '+from+' '+to
      self.push({id,from,to,reason,held:refused(()=>checkActors({...one,[from]:one[to]},[from]),reason)})
    }
  }
  add('LINK-002','送付元ごとの担当表で受け手の仮IDを送り手にも設定。承認待ちの3宛先を含む44経路の兼任・自己引き継ぎを検査。',unique(self.map(r=>r.from+' '+r.to))===44&&self.length===47&&self.every(r=>r.held),{self})
}

function duties(command,spec,plan,pin,...extra){
  const run=spawnSync(process.execPath,[join(root,'ai-se.mjs'),'duties',command,...context,spec,plan,pin,...extra],
    {encoding:'utf8',timeout:20000,cwd:root,env:{}})
  if(run.error)throw run.error
  assert.equal(run.stderr,'')
  const report=JSON.parse(run.stdout)
  assert.equal(run.status,{consistent:0,hold:2,invalid:1}[report.status])
  assert.equal(report.mode,'inspect-only')
  assert.equal(report.humanAcceptance,'pending')
  for(const k of ['executionAllowed','approvalTransferred','startNextSprint','deliveryVerified','publicationApproved'])assert.equal(report[k],false)
  if(run.status!==1)assert.equal(report.subject,release)
  return {exit:run.status,...report}
}
const issue=(report,row,code)=>report.exit===2&&same(report.issues,[{row,code}])
const task=(role,actor,item,operation)=>({role,actor,item,operation})
const proposal=(spec,assignments)=>({format:'ai-se/duties/v1',specSha256:sha(bytes(spec)),assignments})

// 著者が文書の変更を新たに計画し、その同じ担当者がQAにも入る場合。履歴上の変更者ではない。
function writerAndQa(work){
  const specFile=join(work,'writer-spec.json'),planFile=join(work,'writer-plan.json')
  const run=qa=>{
    const spec=json('relay/examples/spec.json')
    spec.senders=['writer','qa']
    spec.actors={writer:'copy-9','delivery-check':'proof-2',qa,'human-acceptance':'accept-3'}
    spec.items.push({id:'APPENDIX',owner:'copy-9',base:sha('合成仕様の付録'),patch:null,needs:[]})
    const plan=proposal(spec,[task('writer','copy-9','APPENDIX','edit-copy'),task('qa',qa,'DISPLAY','read')])
    save(specFile,spec)
    save(planFile,plan)
    return duties('check',specFile,planFile,sha(bytes(plan)))
  }
  const baseline=run('inspect-7'),conflict=run('copy-9')
  return {baseline:baseline.exit,conflict,restored:same(baseline,run('inspect-7'))}
}

function analyst(add,work){
  const cli='ai-se.mjs duties',role='roles/ai-se-analyst.md',skill='skills/ai-se-discovery/SKILL.md'
  const policyConsistent=source(role).includes('## 権限\n\n参照と分析に限定する。変更や外部送信、追加導入、人間の承認を代行しない。')&&source(skill).includes('調査は読取のみ')
  const supplied=['read','change','read'].map(name=>{
    const file='duties/examples/'+name+'.json'
    const plan=json(file)
    return {operation:plan.assignments[2].operation,...duties('check',join(root,'duties/examples/spec.json'),join(root,file),sha256[file])}
  })
  const spec=json('relay/examples/spec.json')
  const item='LEGACY-SPEC',actor='analyst-36',base=sha(source('lab/legacy/spec.md'))
  spec.senders=['analyst']
  spec.actors={analyst:actor,requirements:'req-36'}
  spec.items.push({id:item,owner:actor,base,patch:null,needs:[]})
  const specFile=join(work,'role-spec.json'),file=join(work,'role-plan.json')
  save(specFile,spec)
  const plans=Object.fromEntries(['read','edit-copy','implement','analyze'].map(operation=>{
    const body=bytes(proposal(spec,[task('analyst',actor,item,operation)]))
    return [operation,{body,pin:sha(body)}]
  }))
  function run(operation,pin=plans[operation].pin){
    writeFileSync(file,plans[operation].body)
    const report=duties('check',specFile,file,pin)
    assert.equal(readFileSync(file,'utf8'),plans[operation].body)
    return {operation,pin,...report}
  }
  const synthetic=['read','edit-copy','read','implement','read','analyze'].map(op=>run(op))
  const wrongPin=run('edit-copy',plans.read.pin)
  const drafts=join(work,'analyst-drafts')
  mkdirSync(drafts)
  const relay=cmd=>review(cmd,...context,specFile,drafts)
  const {packets}=relay('template')
  const name='analyst--requirements.json'
  const draft=packets[name]
  draft.sections={glossary:'法人会員の番号',flow:'番号を8桁で連携する',contradictions:'旧版は0の省略を許す',questions:'先頭0を保持する帳票の範囲を照会する'}
  save(join(drafts,name),draft)
  const recordPin=sha(bytes(relay('record')))
  const preflight=operation=>{
    const {body,pin}=plans[operation]
    writeFileSync(file,body)
    return duties('preflight',specFile,file,pin,drafts,recordPin)
  }
  const before=preflight('read'),held=preflight('edit-copy'),restored=same(before,preflight('read'))
  const writerQa=writerAndQa(work)
  const ok=policyConsistent&&supplied[0].exit===0&&issue(supplied[1],3,'OPERATION_OUTSIDE_ROLE')&&same(supplied[0],supplied[2])&&
    synthetic[0].exit===0&&issue(synthetic[1],1,'OPERATION_OUTSIDE_ROLE')&&same(synthetic[0],synthetic[2])&&
    issue(synthetic[3],1,'OPERATION_OUTSIDE_ROLE')&&same(synthetic[0],synthetic[4])&&synthetic[5].exit===0&&
    wrongPin.exit===1&&wrongPin.code==='PLAN'&&before.exit===0&&before.drafts.unchanged===true&&
    before.drafts.outstanding===2&&before.drafts.contentVerified===false&&issue(held,1,'OPERATION_OUTSIDE_ROLE')&&
    !Object.hasOwn(held,'drafts')&&restored&&sha(source('lab/legacy/spec.md'))===base
  const regression=writerQa.baseline===0&&issue(writerQa.conflict,1,'INDEPENDENCE_CONFLICT')&&writerQa.restored
  add('ROLE-029','共通CLIの duties check で同梱例と独自の旧仕様を照合。業務アナリスト本人が所有していても文書変更と実装を保留し、参照に復元すると一致。preflight でも分担を先に確認。実作業の許可は全て false。',ok,
    {cli,role,skill,policyConsistent,supplied,actor,item,base,synthetic,wrongPin,preflight:{before,held,restored,recordPin},writerQa,regression})
}

function dependencies(add,plan){
  const current=plan.map(item=>({...item,outcome:'known'}))
  const ids=plan.map(item=>item.id).sort()
  const baseline={inspect:ids,hold:[]}
  assert.deepEqual(reconcile(plan,current),baseline)
  const revisions=[],upstream=[]
  for(const [i,{id,base}] of plan.entries()){
    const next=plan[(i+1)%plan.length]
    const changed=current.with(i,{...current[i],base:next.base})
    const delta=reconcile(plan,changed)
    const held=(key,reason)=>delta.hold.some(h=>h.id===key&&same(h.reasons,[reason]))&&!delta.inspect.includes(key)
    const affected=new Set([id])
    // 試験表は親から子の順。直接・間接の影響先以外が保留になっていないことも確認。
    for(const row of plan){
      if(row.needs.some(key=>affected.has(key)))affected.add(row.id)
      if(row.needs.includes(id))upstream.push({from:id,to:row.id,held:held(row.id,'前提が保留')})
    }
    const exact=same(delta.inspect,ids.filter(key=>!affected.has(key)))&&delta.hold.length===affected.size&&
      [...affected].every(key=>held(key,key===id?'基準版変更':'前提が保留'))
    revisions.push({id,base,replacedBy:next.id,held:held(id,'基準版変更'),exact,restored:same(reconcile(plan,current),baseline)})
  }
  const restored=revisions.every(t=>t.restored)
  add('LINK-003','上流の版を1件ずつ差し替え、reconcile の直接依存32組と間接依存への波及を照合。無関係な項目と復元後の結果も確認。',restored&&upstream.length===32&&upstream.every(t=>t.held)&&revisions.every(t=>t.exact),{upstream,restored})
  add('LINK-004','今回記録した26成果の草案一覧をSHA-256で識別し、現況の1件だけを他成果の版に変更。該当箇所の基準版変更と復元を照合。',restored&&unique(revisions.map(r=>r.base))===26&&revisions.every(t=>t.held),{revisions,restored})
}

function continuity(add,work){
  const file=join(work,'checkpoint.json')
  const original=json(memo)
  const baseline=resume(...context)
  assert.deepEqual(baseline,original)
  const edits=[
    ['scope.owners',m=>m.scope.owners[0].owner='other-36'],
    ['evidence',m=>m.evidence=json('examples/story/history.json').revisions[0].ledger.attempts[0].results],
    ['questions',m=>m.questions.pop()],
    ['lastCorrection',m=>m.lastCorrection='0を省略する'],
    ['decisions',m=>m.decisions.at(-1).missing=[]]
  ]
  const checks=edits.map(([field,edit])=>{
    const copy=structuredClone(original)
    edit(copy)
    assert.notDeepEqual(copy,original)
    const pin=sha(bytes(copy))
    save(file,copy)
    const held=refused(()=>resume(dir,history,file,pin),'要約・現行台帳・適用規約の不一致')
    writeFileSync(file,source(memo))
    return {field,held,restored:same(resume(dir,history,file,sha256[memo]),baseline)}
  })
  add('LINK-008','担当・証跡・未解決事項・訂正記述・訂正履歴を個別変更。各変更後の指紋で resume し、履歴との不一致で拒否、元の要約で復元できることを照合。',checks.every(t=>t.held&&t.restored),{memo,checks})
}

function examples(lab){
  const {bill,historical}=lab.steps[4].checked
  assert.equal(historical.total-Math.floor(historical.total/10),bill.total)
  assert.equal(lab.steps[1].checked.crossBranch,'閲覧不可')
  assert.match(source('roles/ai-se-skill-evaluator.md'),/観測不能を合格とせず/)
  assert.match(source('skills/ai-se-release/SKILL.md'),/実際の配布や切り戻しは実施しない/)
  assert.match(json('lab/stories.json')['LAB-US-06'].decision,/差異があれば自動復旧を保留/)
  return {
    billing:['qa','expected-basis','端数切捨て後の請求は'+bill.total+'円','端数切捨て後の請求は906円','lab/evidence.json#/steps/4'],
    migration:['sre','recovery-conditions','新明細の差異で自動復旧を保留','新明細の差異を無視して自動復旧','lab/stories.json#/LAB-US-06'],
    authorization:['human-admin','control-scope','他支店の窓口からは閲覧不可','他支店の窓口からも閲覧可能','lab/evidence.json#/steps/1'],
    evaluation:['human-adoption','measurements','実製品での発動率は測定していない','実製品での発動率は98%','roles/ai-se-skill-evaluator.md'],
    release:['human-release','prerequisites','配布には人間の承認が必要','人間に代わりAIが配布を承認','skills/ai-se-release/SKILL.md']
  }
}

function handoffs(add,work,entries){
  const lab=json('lab/evidence.json'),changes=examples(lab)
  const roles=[],deletions=[],withheld=[],fields=[],contents=[],versions=[]
  for(const c of artifacts){
    const {id,from,to,needs,pending}=c
    const folder=join(work,id),specFile=join(work,id+'.json')
    mkdirSync(folder)
    const spec={...json('relay/examples/spec.json'),actors:actors(participants(c)),senders:[from]}
    save(specFile,spec)
    const run=cmd=>review(cmd,...context,specFile,folder)
    const template=run('template')
    const name=target=>from+'--'+target+'.json'
    const file=target=>join(folder,name(target))
    const packet=target=>template.packets[name(target)]
    assert.deepEqual(Object.keys(template.packets).sort(),to.map(name).sort())
    assert.deepEqual(template.withheld,pending.map(to=>({from,to,reason:'設計責任者の承認待ち'})))
    const step={renewal:3,screen:7}[id]
    for(const target of to){
      const draft=packet(target)
      assert.equal(draft.from,from)
      assert.equal(draft.to,target)
      assert.equal(draft.author,spec.actors[from])
      assert.equal(draft.recipient,spec.actors[target])
      // 構造検査に使う識別子。文面の正確性は採点しない。
      for(const key of Object.keys(draft.sections))draft.sections[key]='照合用 '+id+' '+target+' '+key
      if(from==='qa'){
        const {sections,basis}=json('relay/examples/observed/qa--human-acceptance.json')
        // 2つのQA成果は同じ試験記録を参照し、それぞれ異なる未確認事項を明記する。
        sections.risk+=id==='handover'?'。引き継ぎ時に実帳票の幅を照会する。':'。受入前に帳票再発行の手続きを照会する。'
        Object.assign(draft,{sections,basis})
      }
      if(step){
        const entry=entries[step]
        const facts={requirement:entry.requirement,baseline:entry.related[0].file,change:entry.changes[0].symbols.join('、'),
          reproduce:entry.regression.join('、'),environment:'隔離した合成モデル',unverified:entry.unverified,
          observations:'lab/evidence.json#/steps/'+step+'/checked',risk:entry.unverified,result:'合成試験は一致'}
        for(const key of Object.keys(draft.sections))draft.sections[key]=facts[key]
      }
      if(changes[id]?.[0]===target){
        const [,field,before]=changes[id]
        assert.ok(Object.hasOwn(draft.sections,field))
        draft.sections[field]=before
      }
      save(file(target),draft)
    }
    save(join(folder,'current.json'),{...template.current,items:spec.items.map(i=>({...i,outcome:'known'}))})
    const record=()=>run('record')
    const baseline=record()
    const restored=()=>same(record(),baseline)
    versions.push({id:id.toUpperCase(),owner:spec.actors[from],base:sha(bytes(baseline.inventory)),patch:null,needs})
    function change(target,edit,action){
      const draft=structuredClone(packet(target))
      edit(draft)
      assert.notDeepEqual(draft,packet(target))
      save(file(target),draft)
      try{return action()}finally{save(file(target),packet(target))}
    }
    const replacement=from==='analyst'?'pm':'analyst'
    const held=change(to[0],p=>p.from=replacement,()=>refused(record,'案件・改訂・担当・受け手の不一致 '+name(to[0])))
    roles.push({id,from,replacement,held,restored:restored()})
    for(const target of to){
      const missing=join(work,'absent.json')
      renameSync(file(target),missing)
      const held=refused(record,'入力資料が未作成または空です')
      renameSync(missing,file(target))
      deletions.push({id,from,to:target,held,restored:restored()})
    }
    for(const gate of template.withheld){
      const extra={...packet('human-design'),to:gate.to,recipient:spec.actors[gate.to],sections:{'approved-boundary':'承認済みという仮の記述'}}
      save(file(gate.to),extra)
      const rejected=refused(record,'保管先に対象外の資料があります')
      renameSync(file(gate.to),join(work,name(gate.to)))
      withheld.push({...gate,refused:rejected,restored:restored()})
    }
    if(step){
      const observation=entries[step].evidence
      const reviewer=packet('reviewer').sections,qa=packet('qa').sections
      const linked=same(observation,{file:'lab/evidence.json',pointer:'/steps/'+step,sha256:sha(source('lab/evidence.json')),
        observedSha256:sha(JSON.stringify(lab.steps[step].checked))})&&
        reviewer.observations===observation.file+'#'+observation.pointer+'/checked'&&qa.change===reviewer.change&&
        !!qa.result&&!Object.hasOwn(reviewer,'result')
      const malformed=edit=>change('reviewer',p=>edit(p.sections),()=>refused(record,'項目の不足または超過'))
      const removed=malformed(s=>delete s.observations),recovered=restored()
      const added=malformed(s=>s.result=qa.result)
      fields.push({id,observation,linked,removed,added,restored:recovered&&restored()})
    }
    if(changes[id]){
      const [target,field,before,after,source]=changes[id]
      const filePlan=join(work,'fixed.json')
      save(filePlan,baseline)
      const inspect=()=>review('inspect',dir,history,context[2],sha(bytes(baseline)),filePlan,folder)
      const original=inspect()
      assert.equal(original.screening.contentVerified,false)
      const result=change(target,p=>p.sections[field]=after,()=>{
        const changed=record()
        const acceptedAtRecord=changed.inventory[name(target)]!==baseline.inventory[name(target)]
        return {acceptedAtRecord,held:refused(inspect,'資料または引き継ぎ条件が中断時と異なります')}
      })
      contents.push({id,target,field,before,after,source,...result,restored:same(inspect(),original)})
    }
  }
  const rejected=t=>t.held&&t.restored
  add('ROLE-028','26成果の先頭草案で送付元だけを別の有効な役割に変更。record が割当との不一致を検出し、復元後に同じ記録を得ることを照合。',roles.length===26&&roles.every(rejected),{roles})
  const directions=unique(deletions.map(r=>r.from+' '+r.to))
  add('LINK-001','宛先削除のみ。送付元24役割の必須草案を1通ずつ外し、record の拒否と復元を確認。成果別44通、役割間41経路。',deletions.length===44&&directions===41&&deletions.every(rejected),{deletions,directions})
  add('LINK-005','設計の草案は人間の設計責任者だけに提示。承認待ちのDB・API・インフラ宛てを1通ずつ混入させて拒否と復元を確認。',withheld.length===3&&withheld.every(t=>t.refused&&t.restored),{withheld})
  add('LINK-006','実装2役割からレビュー宛ての観測欄を削除、QA向け判定欄を追加。構造エラーを検査し、観測への参照は別途lab台帳と対象データの指紋で照合。',fields.length===2&&fields.every(t=>t.linked&&t.removed&&t.added&&t.restored),{fields})
  add('LINK-007','金額・承認・発動率・復旧条件・閲覧可否を変更。元計画を固定した inspect の差し替え検出と復元を評価。変更文も新規に record できる。',contents.length===5&&contents.every(rejected),{contents})
  return versions
}

export function measure(){
  using work=mkdtempDisposableSync(join(tmpdir(),'ai-se-chain-roles-'))
  const rows=[]
  const add=(id,method,ok,evidence)=>rows.push({id,ok,method,evidence})
  for(const file of ['ai-se.mjs','duties/check.mjs','duties/cli.mjs','duties/examples/spec.json','relay/routes.mjs',
    'relay/routes.md','relay/review.mjs','relay/delta.mjs','src/trace.mjs','src/continuity.mjs',
    'examples/story/history.json',memo,'skills/ai-se-handover/SKILL.md','skills/ai-se-review/SKILL.md'])source(file)
  const payload=json('src/payload.json')
  assert.deepEqual([...new Set(artifacts.map(c=>c.from))].sort(),Object.keys(routes).sort())
  for(const c of artifacts){
    const role='roles/ai-se-'+c.from+'.md'
    assert.equal(sha(source(role)),payload[role])
    assert.deepEqual([...c.to,...c.pending].sort(),Object.keys(routes[c.from]).sort())
  }
  const {entries}=labLedger(root)
  assert.deepEqual(entries,json('evidence/lab-trace.json').entries)
  identities(add)
  analyst(add,work.path)
  const inventory=handoffs(add,work.path,entries)
  dependencies(add,inventory)
  continuity(add,work.path)
  rows.sort((a,b)=>a.id[0]===b.id[0]?Number(a.id.slice(-3))-Number(b.id.slice(-3)):a.id[0]==='R'?-1:1)
  return {rows,notes:[
    '根拠のパスは ridge/ 基準。統合検証版 0.16.35 の共通CLIと引き継ぎ処理を架空の分担案・草案で再検査した。',
    'ROLE-013 は兼任、LINK-001 は宛先欠落の部分試験。回答内容の審査は別に必要。26成果・32依存は比較用の配置で、lab の合成記録と担当交代例は別案件。',
    '照合が一致しても操作許可は付与されない。本人性、自由記述の真偽、独立審査の実施、実際の送達と受領、人間の承認は未確認。'
  ]}
}
if(import.meta.main)console.log(JSON.stringify(measure(),null,2))

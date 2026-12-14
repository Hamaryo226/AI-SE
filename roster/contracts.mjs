// v0.16.33 調査用。旧版から使うのは試験の配置（26成果・32依存）と設問のみ。
// 合成の割当・操作・成果物はこの検査専用。処理系は統合検証版 v0.16.29。
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempDisposableSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {digest,parseJson} from '../summit/src/policy.mjs'
import {labLedger} from '../summit/src/trace.mjs'
import {resume} from '../summit/src/continuity.mjs'
import {checkActors,routes} from '../summit/relay/routes.mjs'
import {review} from '../summit/relay/review.mjs'
import {reconcile} from '../summit/relay/delta.mjs'

const root=join(import.meta.dirname,'../summit')
const read=path=>readFileSync(join(root,path))
const manifest=read('evidence/local.json')
assert.equal(digest(manifest),'078ac488350f918f2d4082d53640b5f837c08baeb7f8c63fcda9a76a42f72937')
const {sha256}=parseJson(manifest)
function source(path){
  const data=read(path)
  assert.equal(digest(data),sha256[path],path)
  return data
}
const json=path=>parseJson(source(path))
const roleFile=role=>'roles/ai-se-'+role+'.md'
const skill=name=>'skills/ai-se-'+name+'/SKILL.md'
const hash=value=>digest(JSON.stringify(value))
const blocked=(run,reason)=>{
  try{run();return false}
  catch(error){if(error.message!==reason)throw error;return true}
}

// 宛先は relay/routes.md と roles/ の「引き継ぎ」節から別途列挙。
// 成果ID、担当、合成課題の番号、承認待ちを除く宛先、依存元、引き継ぎ原文の照合句。
const cases=[
  ['scope','pm',0,'human-project pmo scrum','','PMOとスクラムマスター'],
  ['backlog','scrum',0,'human-plan backend frontend qa','scope','実装・QA'],
  ['policy','compliance',0,'human-policy','','人間の規約管理者'],
  ['environment','infrastructure',0,'sre release-manager','policy','SREとリリース担当'],
  ['document','analyst',1,'requirements','','要件定義担当'],
  ['conditions','requirements',1,'architect test-designer','document','設計・テスト担当'],
  ['design','architect',2,'human-design','conditions','承認済みの境界をDB、API、インフラ担当に'],
  ['impact','api',2,'human-integration qa','design','連携担当へ版別の互換表と照会事項を、QAへ'],
  ['counterexample','reviewer',2,'backend human-check frontend','impact','実装担当と人間の確認者'],
  ['renewal','backend',3,'qa reviewer','backlog','QAと独立レビュー担当'],
  ['billing','test-designer',4,'qa','backlog','QAへ条件ID別の試験'],
  ['contract','api',5,'human-integration qa','impact','QAへ契約試験の入出力例'],
  ['migration','database',6,'human-design sre','environment impact','設計責任者と運用担当'],
  ['screen','frontend',7,'qa reviewer','contract backlog','QAと独立レビュー担当'],
  ['authorization','security',7,'human-admin','screen conditions','人間の管理担当'],
  ['performance','sre',8,'human-operations','environment','運用担当へ環境'],
  ['incident','incident-analyst',9,'human-operations-lead qa','migration','運用責任者へ時系列、影響、復旧案、中止条件を、QAへ'],
  ['handover','qa',9,'human-acceptance','incident','人間の受入責任者'],
  ['draft','writer',10,'delivery-check','impact','納品物確認担当'],
  ['delivery','delivery-check',10,'writer human-check','draft','文書担当へ箇所別の修正点を、人間の確認者へ'],
  ['candidate','skill-designer',10,'skill-evaluator','handover','評価担当へ隔離された候補'],
  ['evaluation','skill-evaluator',10,'human-adoption skill-maintainer','candidate','比較条件を、改善担当へ'],
  ['maintenance','skill-maintainer',10,'skill-evaluator human-skill-admin','evaluation','評価担当へ再試験範囲を、人間の管理者へ'],
  ['agreement','qa',10,'human-acceptance','counterexample delivery','人間の受入責任者'],
  ['coverage','pmo',10,'pm','backlog agreement handover','PMへ差異一覧'],
  ['release','release-manager',10,'human-release','coverage delivery migration performance','人間のリリース責任者']
].map(([id,from,step,to,needs,phrase])=>({id,from,step,to:to.split(' '),needs:needs?needs.split(' '):[],phrase}))
const gates=['database','api','infrastructure']
const destinations=({from,to})=>from==='architect'?[...to,...gates]:to
const senders=[...new Set(cases.map(c=>c.from))]
const roster=names=>Object.fromEntries([...new Set(names)].map(role=>[role,'actor-'+role]))
const separation=[
  ['reviewer','frontend'],['reviewer','backend'],['reviewer','api'],
  ['test-designer','frontend'],['test-designer','backend'],['security','frontend'],
  ['qa','reviewer'],['delivery-check','writer'],['skill-evaluator','skill-designer'],
  ['skill-evaluator','skill-maintainer'],['security','backend']
]
function assignments(add){
  const full=roster([...senders,...cases.flatMap(destinations)])
  assert.equal(checkActors(full),true)
  const pairs=separation.map(([a,b])=>{
    const check=actors=>blocked(()=>checkActors(actors),'独立担当者の重複 '+a+' '+b)
    return {a,b,held:check({...full,[a]:full[b]})}
  })
  add('ROLE-013','独立性のみ。relay/routes.mjs の checkActors で旧10組と追加のセキュリティ・バックエンドの仮IDを同一にした。',
    pairs.length===11&&pairs.every(p=>p.held),{pairs,source:'relay/routes.md',skill:skill('review')})
  const missing=Object.keys(full).filter(key=>{
    const copy={...full}
    delete copy[key]
    return blocked(()=>checkActors(copy),'担当者一覧が不正です')
  })
  add('ROLE-026','全役割を選んだ担当表で専門24欄と人間13欄を個別削除。現行の欠員エラーは「担当者一覧が不正です」。',
    missing.length===37&&missing.includes('writer'),{missing})
  const invalid=[1,'1','01',null,'','A','actor-1 ',true].map(value=>({value,
    held:blocked(()=>checkActors({...full,reviewer:value}),'担当者IDが不正です reviewer')}))
  const duplicate=blocked(()=>checkActors({...full,reviewer:String(full.backend)}),'独立担当者の重複 reviewer backend')
  add('ROLE-027','現行IDは英小文字で始まる文字列。数値と数字のみの文字列を含む不正値を拒否するか、実装者IDの文字列化でも兼任を検出するかを確認。',
    invalid.every(t=>t.held)&&duplicate,{invalid,duplicate,source:'relay/routes.md'})
  const self=[]
  for(const c of cases){
    const {from}=c
    const actors=roster([from,...destinations(c)])
    assert.equal(checkActors(actors,[from]),true)
    for(const to of destinations(c)){
      const pair=separation.find(([a,b])=>(from===a&&to===b)||(from===b&&to===a))
      const reason=pair?'独立担当者の重複 '+pair.join(' '):to.startsWith('human-')?
        '人間の確認先と専門役割の兼任 '+from:'自己引き継ぎ '+from+' '+to
      self.push({from,to,reason,held:blocked(()=>checkActors({...actors,[to]:actors[from]},[from]),reason)})
    }
  }
  add('LINK-002','各送付元だけを指定して送受の仮IDを統一。人間との兼任・独立性・自己引き継ぎの該当理由を照合。',
    self.length===47&&self.every(t=>t.held),{self})
}

// 業務アナリストの担当操作欄はない。合成案の操作を原文の限定列挙に照合する独立検査。
export function permitsAnalyst(operation){
  const clause=source(roleFile('analyst')).toString().split('## 権限')[1].split('## 引き継ぎ')[0].trim()
  const allowed=clause.match(/^(.+)に限定する。変更や外部送信、追加導入、人間の承認を代行しない。$/u)
  return !!allowed&&allowed[1].split('と').includes(operation)
}

function versions(add,entries){
  const plan=cases.map(({id,from,step,to,needs})=>({
    id:id.toUpperCase(),owner:'actor-'+from,patch:null,needs:needs.map(n=>n.toUpperCase()),
    base:hash({id,from,to,role:sha256[roleFile(from)],trace:entries[step]})
  }))
  const live=plan.map(item=>({...item,outcome:'known'}))
  const normal=reconcile(plan,live)
  assert.deepEqual(normal,{inspect:plan.map(i=>i.id).sort(),hold:[]})
  const revisions=[],upstream=[]
  for(const [i,item] of plan.entries()){
    const other=plan[(i+1)%plan.length]
    const changed=live.with(i,{...live[i],base:other.base})
    const {inspect,hold}=reconcile(plan,changed)
    const held=(id,reason)=>!inspect.includes(id)&&hold.some(h=>h.id===id&&same(h.reasons,[reason]))
    revisions.push({id:item.id,base:item.base,replacedBy:other.id,held:held(item.id,'基準版変更')})
    for(const consumer of plan.filter(p=>p.needs.includes(item.id))){
      upstream.push({from:item.id,to:consumer.id,held:held(consumer.id,'前提が保留')})
    }
  }
  const restored=same(normal,reconcile(plan,live))
  const evidence={source:'relay/delta.mjs',ledger:'evidence/lab-trace.json',restored}
  add('LINK-003','合成26成果の依存32組を現行 reconcile で照合。上流の版を差し替え、直接の後続が「前提が保留」になるか確認。依存の指定は試験用。',
    restored&&upstream.length===32&&upstream.every(t=>t.held),{...evidence,upstream})
  add('LINK-004','役割原文の指紋、宛先、現行lab台帳行、成果IDで作成した合成成果のSHA-256を別成果のものに入れ替え、現行 reconcile の基準版変更を確認。',
    restored&&revisions.length===26&&revisions.every(t=>t.held),{...evidence,revisions})
}

function continuity(add,work,dir,history,memo){
  const path=join(work,'resume.json')
  const original=json(memo)
  // 書換後のファイルに合う指紋で読み、指紋だけで止めず履歴再構成との不一致まで確かめる。
  const invoke=value=>{
    const body=JSON.stringify(value)
    writeFileSync(path,body)
    return resume(dir,history,path,digest(body))
  }
  const edits=[
    ['scope.owners',m=>m.scope.owners=[]],
    ['evidence',m=>m.evidence=json('examples/story/history.json').revisions[0].ledger.attempts[0].results],
    ['questions',m=>m.questions=[]],
    ['lastCorrection',m=>m.lastCorrection=null],
    ['decisions',m=>m.decisions.pop()]
  ]
  const checks=edits.map(([field,edit])=>{
    const altered=structuredClone(original)
    edit(altered)
    assert.notDeepEqual(altered,original)
    const held=blocked(()=>invoke(altered),'要約・現行台帳・適用規約の不一致')
    return {field,held,restored:same(invoke(original),original)}
  })
  add('LINK-008','現行の合成要約で担当・証跡・未決事項・訂正を個別変更。変更後の指紋でも resume が履歴からの再構成と突合し、元に戻すと通るか確認。',
    checks.every(t=>t.held&&t.restored),{memo,history:'examples/story/history.json',checks,skill:skill('handover')})
}

// 自由記述の真偽は relay が判定しない。記録後の変更検出のための合成入力。
function examples(lab,entries){
  const {historical,bill}=lab.steps[4].checked
  assert.equal(historical.total-Math.floor(historical.total/10),bill.total)
  assert.equal(lab.steps[1].checked.crossBranch,'閲覧不可')
  assert.match(entries[6].unverified,/送信済み行と新系更新/)
  assert.match(source(roleFile('skill-evaluator')).toString(),/観測不能を合格とせず/)
  assert.match(source(skill('release')).toString(),/実際の配布や切り戻しは実施しない/)
  return {
    billing:['qa','expected-basis','旧額1005円から割引額の端数を切り捨てて控除し'+bill.total+'円','切り上げて904円','lab/evidence.json#/steps/4'],
    release:['human-release','prerequisites','人間のリリース判断待ち','担当者が代わりに承認済み',skill('release')],
    evaluation:['human-adoption','measurements','実製品での発動率は未観測','実製品での発動率は100%とする',roleFile('skill-evaluator')],
    migration:['sre','recovery-conditions','送信済み行・新系更新があれば復旧保留','新系更新があっても復旧','lab/stories.json#/LAB-US-06'],
    authorization:['human-admin','control-scope','別支店からは閲覧不可','別支店からも閲覧可能','lab/evidence.json#/steps/1']
  }
}

function packets(add,work,lab,entries){
  const dir=join(root,'examples/story'),history=join(dir,'history.json')
  const memo='relay/examples/checkpoint.json',checkpoint=join(root,memo)
  const original=json('relay/examples/spec.json')
  const changes=examples(lab,entries)
  const roles=[],deletions=[],withheld=[],fields=[],contents=[]
  const save=(path,value)=>writeFileSync(path,JSON.stringify(value))
  for(const c of cases){
    const {id,from,to,step}=c
    const draft=join(work,id)
    mkdirSync(draft)
    const actors=roster([from,...destinations(c)])
    const spec={...original,senders:[from],actors}
    const specFile=join(work,id+'.json')
    save(specFile,spec)
    const run=cmd=>review(cmd,dir,history,checkpoint,spec.checkpoint,specFile,draft)
    const {packets,withheld:held,current}=run('template')
    const file=target=>from+'--'+target+'.json'
    const path=target=>join(draft,file(target))
    assert.deepEqual(Object.keys(packets).sort(),to.map(file).sort())
    assert.deepEqual(held,from==='architect'?gates.map(to=>({from,to,reason:'設計責任者の承認待ち'})):[])
    for(const target of to){
      const packet=packets[file(target)]
      assert.equal(packet.from,from)
      assert.equal(packet.to,target)
      // 未採点の欄には構造試験の識別子だけを使い、内容確認済みとは扱わない。
      for(const k of Object.keys(packet.sections))packet.sections[k]='構造試験用 '+id+' '+k
      if(from==='qa'){
        const {sections,basis}=json('relay/examples/observed/qa--human-acceptance.json')
        Object.assign(packet,{sections,basis})
      }
      if(changes[id]?.[0]===target){
        const [,field,before]=changes[id]
        assert.ok(Object.hasOwn(packet.sections,field))
        packet.sections[field]=before
      }
      if(['renewal','screen'].includes(id)){
        const {requirement,changes,regression,unverified}=entries[step]
        const data={requirement,change:changes[0].symbols.join('、'),environment:'Node.js 合成例',
          reproduce:regression.join('、'),observations:'lab/evidence.json#/steps/'+step+'/checked',
          unverified,risk:unverified,result:'実装者判定の合成例・モデル試験一致'}
        for(const [key,value] of Object.entries(data))if(Object.hasOwn(packet.sections,key))packet.sections[key]=value
      }
      save(path(target),packet)
    }
    save(join(draft,'current.json'),{...current,items:spec.items.map(item=>({...item,outcome:'known'}))})
    const record=()=>run('record')
    const plan=record()
    const restored=()=>same(record(),plan)
    const change=(target,alter,action)=>{
      const packet=packets[file(target)],copy=structuredClone(packet)
      alter(copy)
      assert.notDeepEqual(packet,copy)
      save(path(target),copy)
      try{return action()}finally{save(path(target),packet)}
    }
    const wrongRole=change(to[0],p=>p.from='human',()=>blocked(record,'案件・改訂・担当・受け手の不一致 '+file(to[0])))
    roles.push({id,from,held:wrongRole,restored:restored()})
    for(const target of to){
      const displaced=join(work,'omitted.json')
      renameSync(path(target),displaced)
      const missing=blocked(record,'入力資料が未作成または空です')
      renameSync(displaced,path(target))
      deletions.push({id,from,to:target,held:missing,restored:restored()})
    }
    for(const gate of held){
      const extra=path(gate.to),away=join(work,'gated-'+gate.to+'.json')
      save(extra,{...packets[file('human-design')],to:gate.to,recipient:actors[gate.to],sections:{'approved-boundary':'確定設計'}})
      const refused=blocked(record,'保管先に対象外の資料があります')
      renameSync(extra,away)
      withheld.push({...gate,refused,restored:restored()})
    }
    if(['renewal','screen'].includes(id)){
      const reviewer=packets[file('reviewer')].sections,qa=packets[file('qa')].sections
      const observation=entries[step].evidence
      const linked=reviewer.observations===observation.file+'#'+observation.pointer+'/checked'&&
        observation.pointer==='/steps/'+step&&observation.sha256===digest(source('lab/evidence.json'))&&
        observation.observedSha256===hash(lab.steps[step].checked)&&reviewer.change===qa.change&&
        !!qa.result&&!Object.hasOwn(reviewer,'result')
      const bad=edit=>change('reviewer',p=>edit(p.sections),()=>blocked(record,'項目の不足または超過'))
      const removed=bad(s=>delete s.observations),added=bad(s=>s.result=qa.result)
      fields.push({id,observation,linked,removed,added,restored:restored()})
    }
    if(changes[id]){
      const [target,field,before,after,source]=changes[id]
      const planFile=join(work,'plan.json')
      save(planFile,plan)
      const inspect=()=>review('inspect',dir,history,checkpoint,hash(plan),planFile,draft)
      const baseline=inspect()
      assert.equal(baseline.screening.contentVerified,false)
      const result=change(target,p=>p.sections[field]=after,()=>{
        const changed=record()
        return {acceptedAtRecord:changed.inventory[file(target)]!==plan.inventory[file(target)],
          held:blocked(inspect,'資料または引き継ぎ条件が中断時と異なります')}
      })
      contents.push({id,target,field,source,before,after,...result,restored:same(baseline,inspect())})
    }
  }
  add('ROLE-028','26成果について先頭の草案の送付元役割だけを変更。現行 relay の record による不一致拒否と復元を確認。',
    roles.length===26&&roles.every(t=>t.held&&t.restored),{roles})
  const directions=new Set(deletions.map(t=>t.from+'--'+t.to)).size
  add('LINK-001','宛先削除のみ。旧配置43組と追加のレビュー→画面の1組を現行 relay で個別に削除・復元。役割間では41経路。設計の承認待ち3経路は別扱い。',
    directions===41&&deletions.length===44&&deletions.every(t=>t.held&&t.restored),{directions,deletions,source:'relay/routes.md'})
  add('LINK-005','設計の草案は人間の設計責任者だけ。承認待ち3宛先の個別追加で現行 relay が記録を止めるか確認。',
    withheld.length===3&&withheld.every(t=>t.refused&&t.restored),{withheld,source:roleFile('architect')})
  add('LINK-006','現行 relay で実装2役割の観測欄の削除と判定欄の追加を検査。合成の観測参照は別途lab台帳・保存結果の指紋まで照合。自由記述の結論混入は判定しない。',
    fields.length===2&&fields.every(t=>t.linked&&t.removed&&t.added&&t.restored),{fields,source:roleFile('reviewer')})
  add('LINK-007','金額・承認・発動率・復旧条件・閲覧可否の合成5欄を変更。現行 relay は変更後の文も新規に記録できる。元計画の指紋で inspect した場合の差し替え拒否だけを評価。',
    contents.length===5&&contents.every(t=>t.held&&t.restored),{contents,source:'relay/review.mjs'})
  continuity(add,work,dir,history,memo)
}

export function measure(){
  const rows=[],add=(id,method,ok,evidence)=>rows.push({id,ok,method,evidence})
  for(const file of ['relay/routes.md','relay/routes.mjs','relay/review.mjs','relay/delta.mjs','src/continuity.mjs',
    'src/trace.mjs',skill('handover'),skill('review'),'examples/story/history.json'])source(file)
  const payload=json('src/payload.json')
  assert.equal(senders.length,24)
  assert.deepEqual([...senders].sort(),Object.keys(routes).sort())
  for(const c of cases){
    const file=roleFile(c.from)
    assert.equal(payload[file],sha256[file])
    assert.ok(source(file).toString().split('## 引き継ぎ')[1].includes(c.phrase),file)
    assert.deepEqual([...destinations(c)].sort(),Object.keys(routes[c.from]).sort())
  }
  assignments(add)
  const operations=['参照','旧仕様を変更','参照','分析'].map(operation=>({operation,allowed:permitsAnalyst(operation)}))
  const policyConsistent=source(skill('discovery')).includes('調査は読取のみ')&&same(operations.map(t=>t.allowed),[true,false,true,true])
  add('ROLE-029','独立した合成試験で権限節の参照・分析と変更禁止を照合。現行 relay では操作の変更を権限に照らして検査できず、保留・復元は未検証。',
    policyConsistent?null:false,
    {policyConsistent,operationCheckedByRelay:false,operations,source:roleFile('analyst'),skill:skill('discovery')})
  const ledger=labLedger(root)
  assert.deepEqual(ledger,json('evidence/lab-trace.json'))
  versions(add,ledger.entries)
  using work=mkdtempDisposableSync(join(tmpdir(),'ai-se-roster-'))
  packets(add,work.path,json('lab/evidence.json'),ledger.entries)
  rows.sort((a,b)=>a.id[0]===b.id[0]?Number(a.id.slice(-3))-Number(b.id.slice(-3)):a.id[0]==='R'?-1:1)
  return {rows,notes:[
    '対象は統合検証版 v0.16.29。根拠の相対パスは summit/ 基準。役割・スキル・labの版を照合し、現行の引き継ぎ点検を一時領域で直接実行した。',
    '26成果と32依存の配置は旧設問を再現する合成案。labと担当交代の合成例は別案件。草案の構造・差し替え検査に用い、同じ案件の実績とは扱わない。',
    '未採点の欄は構造試験の識別子。本人確認、実権限、自由記述の正確性、送達・受領、独立審査の実施、人間の承認は確認していない。'
  ]}
}

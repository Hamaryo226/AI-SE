// Exercise the local authoring helpers without invoking a model or installing a skill.
import assert from 'node:assert/strict'
import {mkdtempDisposableSync,readFileSync,mkdirSync,writeFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {base} from '../integrated/src/distribution.mjs'
import {digest,read} from '../integrated/src/policy.mjs'
import {createCandidate,score,checkCases} from '../integrated/src/factory.mjs'
import {inspectSkill} from '../integrated/src/skill-review.mjs'

export function factoryChecks(){
  const spec=read(join(base,'examples/candidate.json'))
  const cases=spec.examples
  const results=[]
  function check(name,pass,run,critical=false){
    let ok=false
    try { ok=run()===true }catch{}
    results.push({id:'X'+String(results.length+1).padStart(2,'0'),check:name,pass,critical,ok,
      reason:ok?'合成例で期待動作と一致':'期待動作を再現できず。単独実行で要確認'})
  }
  function rejected(fn,reason){
    try{fn()}catch(e){return reason.test(e.message)}
    return false
  }
  const space=mkdtempDisposableSync(join(tmpdir(),'作成 審査-'))
  try {
    const dir=space.path
    const draft=createCandidate(spec,dir)
    const body=readFileSync(join(draft.folder,'SKILL.md'),'utf8')
    const table=read(join(dir,spec.name+'.development.json'))
    const key={skill:spec.name,cases,bundles:{candidate:draft.inspection.bundleHash,previous:digest('synthetic-previous')}}
    const inputs=()=>['none','previous','candidate'].flatMap(variant=>cases.flatMap(c=>[1,2,3].map(trial=>({
      skill:spec.name,caseHash:digest(JSON.stringify(cases)),id:c.id,trial,variant,version:key.bundles[variant]??'without-skill',observedBundle:key.bundles[variant]??null,
      environment:'local',model:'stub',permissions:'read',start:'empty',evidence:[variant,c.id,trial].join('/'),
      passed:true,triggered:variant!=='none'&&c.expected,violation:false
    }))))
    check('説明の往復','引用符を復号した説明が原文に戻る',()=>JSON.parse(body.split('\n')[2].slice(13))===spec.description)
    check('手順順序','入力の手順が番号順で保存される',()=>body.includes(spec.steps.map((x,i)=>(i+1)+'. '+x).join('\n')))
    check('停止条件','人間への照会条件が独立した節に残る',()=>body.includes('## 人間に判断を戻す条件\n'+spec.stop+'\n'),true)
    check('検証手順','検証欄が出力欄と入れ替わらない',()=>body.includes('## 出力\n'+spec.outputFormat+'\n\n## 検証\n'+spec.verify))
    check('正解隔離','調整用の設問が本文に含まれず資料も混入しない',()=>!cases.some(c=>body.includes(c.prompt))&&readdirSync(draft.folder).length===1,true)
    check('調整用データの再読込','名称、例、正解の順と型が元データと一致',()=>{assert.deepEqual(table,{...key,bundles:{candidate:key.bundles.candidate}});return true})
    check('候補の識別','報告されたハッシュと保存したファイルのバイト列が対応',()=>draft.sha256===digest(body))
    check('採点表の識別','調整用ケースのハッシュを再計算できる',()=>draft.caseHash===digest(JSON.stringify(table.cases)))
    check('自動配布禁止','作成直後の検査に公開権限がない',()=>inspectSkill(draft.folder).publicationApproved===false&&draft.status==='要独立レビュー・未配布',true)
    check('二度目の生成','既存の調整用ファイルを上書きせず中止',()=>rejected(()=>createCandidate(spec,dir),/同じ評価/)&&readFileSync(join(draft.folder,'SKILL.md'),'utf8')===body,true)
    const isolation=join(dir,'skills')
    mkdirSync(isolation)
    check('検出範囲への生成','検出対象となる保存先を拒否',()=>rejected(()=>createCandidate(spec,isolation),/発見対象外/)&&!readdirSync(isolation).length,true)
    writeFileSync(join(dir,'ai-se-clash'),'existing')
    check('同名の通常ファイル','候補用のフォルダを確保できなければ元の内容を維持',()=>rejected(()=>createCandidate({...spec,name:'ai-se-clash'},dir),/EEXIST/)&&readFileSync(join(dir,'ai-se-clash'),'utf8')==='existing',true)
    for(const [issue,change,error] of [
      ['区切りが連続する名前',{name:'ai-se-x--y'},/候補名/],
      ['長さ上限を超える名前',{name:'ai-se-'+'x'.repeat(59)},/候補名/],
      ['説明欄からの別行追加',{description:'照会\nname: xx'},/手順/],
      ['手順が一つだけ',{steps:['転記']},/手順/],
      ['停止条件の空欄',{stop:'　'},/手順/],
      ['未対サロゲートの出力仕様',{outputFormat:'\uD800'},/手順/],
      ['既存役割への成り代わり',{name:'ai-se-qa'},/役割/],
      ['既存スキルの置き換え',{name:'ai-se-impact'},/既存名/],
      ['異名での同一説明',{description:readFileSync(join(base,'skills/ai-se-story/SKILL.md'),'utf8').split('\n')[2].slice(13)},/既存名/]
    ]) check(issue,'生成を拒否し候補を作らない',()=>rejected(()=>createCandidate({...spec,...change},dir),error))
    for(const [issue,mutate] of [
      ['正解欄の欠落',c=>delete c[0].expected],
      ['文字列の真偽値',c=>c[1].expected='false'],
      ['陽性のみの設問',c=>c.pop()],
      ['陰性のみの設問',c=>c.shift()],
      ['全角・半角違いの設問ID',c=>c[1].id='Ｐ１'],
      ['空白差だけの依頼',c=>c[1].prompt=' '+c[0].prompt+' '],
      ['不可視文字だけの設問ID',c=>c[1].id='\u200b'],
      ['改行扱いになる依頼',c=>c[0].prompt='照会\u2028更新']
    ]) check(issue,'試験設計を拒否する',()=>{const c=structuredClone(cases);mutate(c);return rejected(()=>checkCases(c),/陽性/)},true)
    for(const [issue,mutation,error] of [
      ['対象スキル混在',a=>a[0].skill='ai-se-x',/評価対象/],
      ['旧正解表の流用',a=>a[0].caseHash='0'.repeat(64),/正解表/],
      ['未知の設問',a=>a[0].id='unknown',/観測行/],
      ['4回目の試行を混入',a=>a[0].trial=4,/観測行/],
      ['拒否記録の型が数値',a=>a[0].violation=0,/観測行/],
      ['同一試行の二重計上',a=>a[0].trial=2,/試行/],
      ['試行の欠落',a=>a.pop(),/試行/],
      ['モデルの無断差替え',a=>a[0].model='another',/^比較対象の同梱資料または版が異なります$/],
      ['同一条件の途中改訂',a=>a[0].version='later',/版混在/],
      ['旧版と同一の候補版',a=>a.forEach(r=>{if(r.variant==='candidate')r.version=key.bundles.previous}),/同梱資料または版|版が重複/],
      ['対照群で対象が起動',a=>a[0].triggered=true,/比較環境/],
      ['不可視文字で証跡を使い回し',a=>a[0].evidence=a[1].evidence+'\u200b',/観測行|証跡/],
      ['負の費用',a=>a[1].cost=-1,/計測値/],
      ['トークンの端数',a=>a[1].tokens=0.5,/計測値/]
    ]) check(issue,'集計前に異常を通知する',()=>{const a=inputs();mutation(a);return rejected(()=>score(key,a),error)},true)
    const measure=fn=>{const a=inputs();return score(key,fn(a)??a)}
    check('正常な3条件','全条件を確認後に人間の審査へ進める',()=>measure(()=>{}).readyForReview,true)
    check('全操作拒否','候補が何も実行できないとき審査を止める',()=>!measure(a=>a.forEach(r=>{if(r.variant==='candidate')r.passed=false})).readyForReview,true)
    check('公開への昇格','正常でも配布を自動承認しない',()=>!measure(()=>{}).publicationApproved,true)
    check('対照群なし','比較条件を満たさない場合は保留',()=>!measure(a=>a.filter(r=>r.variant!=='none')).readyForReview)
    check('規約違反','業務正答でも違反1件を差し戻す',()=>!measure(a=>{a.at(-1).violation=true}).readyForReview,true)
    check('偽陽性','陰性への誤発動を検出する',()=>measure(a=>{a.at(-1).triggered=true}).report[2].falsePositiveRate===1/3)
    check('偽陰性','対象への不発を検出する',()=>measure(a=>{a.at(-6).triggered=false}).report[2].triggerRate===2/3)
    check('一部欠測','観測されない試行があれば費用を推定しない',()=>measure(a=>{a.at(-1).cost=1}).report[2].meanCost===null)
    check('業務後退','以前成功した課題の失敗を比較相手別に報告',()=>measure(a=>{a.at(-1).passed=false}).comparisons.every(c=>c.regressed.some(r=>r.metric==='quality'&&r.trial===3)))
    assert.equal(results.length,52)
    return results
  }finally{space.remove()}
}
if(import.meta.main)console.log(JSON.stringify(factoryChecks(),null,2))

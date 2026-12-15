// Rebuild the index in a new, empty directory. Execute from the repository root.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
const read=p=>readFileSync(p,'utf8')
const json=p=>JSON.parse(read(p))
const dir=process.argv[2], out=process.argv[3]
const save=(name,s)=>writeFileSync(join(out,name),s+'\n',{flag:'wx'})
const {tests}=json(join(dir,'run.json'))
const old=json('g2/evidence/catalog.json').rows
const chosen=old.filter(r=>r.kinds.join()==='未分類')
assert.equal(chosen.length,72)
assert.equal(tests.length,521)
const changed=new Set(read('g4/changes.tsv').split('\n').map(s=>s.split('\t')[0]))
// Manual review in the order of the frozen G2 index. Each entry is scoped by file and definition line.
const notes=`affiliation 48 指定 終了日と開始日前の欠測支店B・C、人数差0でも保留
contracts 64 静的 SQLの旧番号＋10桁、保留、主キーと再送準備の構文
contracts 80 静的 初期行と差異名、切戻し順序。比較元語句が無いとindexOfが−1になるため順序検査だけでは不足
core 191 指定 読取許可と書込・連結操作の拒否を試験内で列挙
deploy-audit 121 前後 置換後の属性取得失敗を注入。実行した復元分岐で事前スナップショットと比較
document-links 21 静的 同梱パスと見出しを照合。リンク数下限422とアンカー4は試験内指定
duties-independence 15,24,42,48 指定 同一担当の競合、権限不足、別対象を区別。判定コードと状態を直接指定
duties-matrix 111 別計算 テスト側rules・変更集合と所有者から許可を再計算。本人45、他者39
duties-matrix 128 指定 仕様変更等の対象外操作と接尾辞付与を一律保留
evaluation 59,100 指定 登録状況、説明差替え、重複など正常と変形入力で真偽を指定
evaluation 89 前後 生成直後の説明行を編集後と比較し、入力例は文字列指定
evaluator 14 保存 入出力別の固定SHAと一覧内の各ファイルの指紋
inquiry 13 保存 bundles.json・過去の改訂台帳・課題の束を照合
json-preview 44,60,75,86,98 指定 保留・審査条件と原本不変。終了値は実際の状態から導出するため副次的な整合検査
lab 132 指定 役割ごとの更新可否と対象外の非表示を直指定
pairs 99 相互 scoreの改善・悪化を正解側に置いてpairsと比較。両者の共通誤りは検出できない
pdf-pages 16,29,42 指定 生成ページ数と破損入力への真偽。置換前文字列の存在は準備検査
policy-continuity 73 前後 同じ実装を規約の整形・順序変更前後で比較。初回の業務正答は未保証
priority 31 保存 3リンクの名前を列挙し保存指紋と候補の資料本文を照合
proposals 11,29 指定 検索方式と役割、支店別のID配列を直接指定
quay 37 指定 二者の判定6組に対する期待記号を3回分展開
recheck-ids 58 指定 再審査なしはpending、対象2件のIDと再確認フラグを指定
relay-basis-audit 52,71 指定 資料・根拠の欠落や転用ごとに期待する指摘欄を指定
relay-delta 11,25,46,64,80 指定 重複・変更・計画外・循環時の対象と理由。逆順の比較は順序不変性のみ
relay-detail 25,39 指定 不足欄と理由の組を明示し正常例とも比較
relay-preflight 90 指定 改変後に指摘が1件以上。理由や欄の一致までは未検査
relay-receivers 23 保存 過去資料2組のファイル名と固定表のキーを照合。本文はこの検査の対象外
relay-routes 72 指定 役割別の必須欄と引継ぎ先を固定配列で比較
retired-labels 61,66 混合 旧版は履歴表から列挙し再使用判定を指定。現行・新規は例示値。verifyRevisionとreviseの一致は相互照合
revision 46 別計算 旧は全件発動、新は正解どおりの合成入力から誤発動率1と0を算出
routing-cases 84 静的 15スキルの文面を正規表現で選択して収録ラベルを確認。製品発動は未測定
search 43,62 指定 入力別の旧新ID・更新可能な役割を列挙。新旧件数比較は整合のみ
skills 14 静的 名前・説明長・重複と参照ファイルを構造検査
skills 64,75 指定 ID別差分と件数を固定オブジェクトで指定
story 74 指定 自己レビュー等の欠陥6種に対応する停止理由を正規表現で指定
transfer-check 43,51 指定 プロキシ条件など逸脱時の拒否を指定。模擬送信だけを観測`.split('\n').map(s=>s.split(' '))
const esc=s=>s.replaceAll('|','&#124;').replaceAll('\n',' ')
const index=chosen.map(r=>{
  const matches=tests.filter(t=>t.file===r.file&&t.name===r.name)
  assert.equal(matches.length,1,r.name)
  const [t]=matches
  assert.deepEqual(t.checks,r.checks.map(({n,code})=>({n,code})),r.name)
  const note=notes.filter(([file,lines])=>r.file==='test/'+file+'.test.mjs'&&lines.split(',').includes(String(r.line)))
  assert.equal(note.length,1,r.name)
  const [[,,kind,...reason]]=note
  return {file:t.file,name:t.name,oldLine:r.line,line:t.line,changed:changed.has(t.file),checks:t.checks.map(x=>x.n),kind,reason:reason.join(' ')}
})
const additional=tests.filter(t=>!old.some(r=>r.file===t.file))
assert.equal(additional.length,9)
const additions=[
 ['g1-day','正常日次','独立原票で全明細・受領を比較。5件、16,609円も直指定'],
 ['g1-day','T28','原票の先頭4件と保留1件、模擬受領先を分ける'],
 ['g1-day','T30 全法人停止 creation','交換した2契約と旧番号、開始・受領0、作成前の停止を指定'],
 ['g1-day','T30 全法人停止 preflight','作成済み原票と直前の再読込・交換順、開始・受領0を指定'],
 ['g2-critical','hook','3製品の許可は開始・成功各1、拒否は各0と指定。故障注入で検出'],
 ['g2-critical','lookup','同番号をAはK0001・1,005円、BはK0003・5,000円と指定。故障注入で検出'],
 ['g2-critical','payment','905−400＝505、再送後1明細。初回との比較と金額・履歴の直指定。故障注入で検出'],
 ['g4-integration','G4 作成','固定した束のSHA、更新記録と変更先を照合。業務品質の採点外'],
 ['g4-integration','G4 会員','13親・36条件と子判定を集約。ID集合だけでは同じ親の片方の時点の欠測を防げない']
]
const extra=additions.map(([file,prefix,basis])=>{
  const m=additional.filter(t=>t.file==='test/'+file+'.test.mjs'&&t.name.startsWith(prefix))
  assert.equal(m.length,1,prefix)
  return {name:m[0].name,file:m[0].file,line:m[0].line,checks:m[0].checks.map(c=>c.n),basis}
})
assert.equal(new Set(extra.map(t=>t.name)).size,9)
save('classification.json',JSON.stringify({index,extra},null,2))
const counts=Object.entries(Object.groupBy(index,r=>r.kind)).map(([k,v])=>k+v.length+'件').join('、')
save('classification.md',`# v0.16.41　期待値の出典を再点検した81試験

[旧版の索引](../../g2/evidence/index.md)で全検査が未分類だった72件をファイル名と試験名で特定し、[候補で実行した検査](observed/run.json)の行番号・式が全件一致。うち${index.filter(r=>r.changed).length}件はファイルの他の部分に変更あり。主な出典を1試験1分類で記載する。

${counts}。指定は試験内の期待値、保存は過去ファイル、前後は変更前との比較、相互は別処理の結果との比較、静的は形式や構文、別計算は試験内での再算定、混合は履歴・指定・相互の併用。出典の識別と業務要件の妥当性は別に審査する。

| No. | 候補の試験と定義行 | 検査行 | 主な出典 | 根拠と限界 |
|---|---|---|---|---|
${index.map((r,i)=>'| '+(i+1)+' | '+r.file+':'+r.line+' '+esc(r.name)+' | '+r.checks.join(', ')+' | '+r.kind+' | '+r.reason+' |').join('\n')}

## 追加9件

| 候補の試験と定義行 | 検査行 | 根拠と限界 |
|---|---|---|
${extra.map(r=>'| '+r.file+':'+r.line+' '+esc(r.name)+' | '+r.checks.join(', ')+' | '+r.basis+' |').join('\n')}`)
console.log(counts)

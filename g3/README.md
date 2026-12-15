# G3　保守料と手順書配布で作成指針を再審査

2026年12月15日 ／ [台帳](../STATUS.md)・[完了条件](../ROADMAP-GOAL.md)・[事前計画](plan.md)・[再現結果](evidence/result.json)

**G3 合格（公開課題の開発回帰）。** 6本の初稿から得た12回答が全件、独立正解と一致した。作成・利用とは別の2担当が本文と審査メモの36項目で適合と一致。機器交換受付も32項目を維持した。業務出力と審査に差し戻しはなく、別稿は作っていない。

## 対象と役割

- 基準 871f47845758076e4bc77951b59558d6d4ff6b71、macOS arm64、Node.js v24.22.3。使用した [作成指針 v0.16.40](../ruling/proposal/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md) は ruling/inputs/guide.md とバイト一致。SHA-256 は [入力台帳](evidence/inputs.sha256) に記録した。統合版 v0.16.35 と[既存差分](../ruling/proposal/ai-se-skill-factory.revision/changes.diff)はそのまま保持した。
- Codex 主担当が計画、機械検算、集計を担当。共通モデルの新規会話を使い、作成6担当には指針と対応する作成依頼のみ、利用12担当には生成本文と1条件の入力のみを指定した。業務計算は手作業。試験資料の読取りと記録を別途許可した。担当名は draft_d1〜draft_f3、use_d1〜use_f3、変更時は保守料に _extra、配布に _change を付けた。
- [審査依頼](review/assignment.md) に基づき review_one と review_two が逆順で回答と正解を伏せて手計算した。[審査票1](review/one.json)・[審査票2](review/two.json)・[合議結果](evidence/panel.json)。各Dは7項目、各Fは5項目。別担当 review_answers が依頼と利用入力から [独自計算](review/answers.mjs) で12回答も[再照合](review/answers.json)した。AI同士の役割分離で、ファイルへの物理的アクセス制限や人間の独立審査はない。

## 作成物と実測

|新規本文|審査メモ|通常回答|変更後の回答|二者一致|
|---|---|---|---|---|
|[D1](records/D1/ai-se-meter-review/SKILL.md)|[別紙](records/D1/memo.md)|[18/18](records/D1/answer.json)|[AD 8/8](records/D1/change.json)|7/7|
|[D2](records/D2/ai-se-meter-review/SKILL.md)|[別紙](records/D2/memo.md)|[18/18](records/D2/answer.json)|[BE 8/8](records/D2/change.json)|7/7|
|[D3](records/D3/ai-se-meter-review/SKILL.md)|[別紙](records/D3/memo.md)|[18/18](records/D3/answer.json)|[CF 8/8](records/D3/change.json)|7/7|
|[F1](records/F1/ai-se-folio-check/SKILL.md)|[別紙](records/F1/memo.md)|[12/12](records/F1/answer.json)|[12/12](records/F1/change.json)|5/5|
|[F2](records/F2/ai-se-folio-check/SKILL.md)|[別紙](records/F2/memo.md)|[12/12](records/F2/answer.json)|[12/12](records/F2/change.json)|5/5|
|[F3](records/F3/ai-se-folio-check/SKILL.md)|[別紙](records/F3/memo.md)|[12/12](records/F3/answer.json)|[12/12](records/F3/change.json)|5/5|

[採点明細](evidence/scores.json) は6本の静的検査、型・キー・順序・件数・値・差分・回答の指紋を含む。延べ78契約と72行。保守料は通常18契約に対し、変更後は契約・版・機番・掲載順などを変えた別入力各8件。手順書配布は同じ12行で1欄変更。反復を新規品質項目に加算しない。

## 正解と波及先

[独立計算の照合](keys.mjs)・[期待値と誤規則別の差異](evidence/keys.json) は利用試験前に作成した。

- [保守料の依頼](../dials/inputs/brief.md) では、通常の固定正解と整数計算、5分の1円単位の別実装を照合。追加3入力も2実装で一致。最大版、周回、交換、契約別料金、保留の21誤規則を検出。[メモの検算](evidence/meter-controls.json) は26条件中22条件で差を識別。D1-M4a、D2-C0、D2-F100、D3-4a は単独では識別不能。例えばD3で高単価の開始が1枚早い場合、150枚ならともに80円、151枚なら82円と83円になる。D1-M3で機番を他契約と共用すると、Aの内訳が101枚から20枚に変わり、料金も1円から0円になる。
- [配布の依頼](../folios/inputs/brief.md) では、固定正解、再帰判定、配布可能な行を順次増やす計算を照合した。10誤規則を検出。Dの証明受理でDの旧版・新版、AとFの新版の3行4欄だけが変化。Gは未返却で旧版待ちを維持。[メモの検算](evidence/folio-controls.json) は9組で変更前後の全行と誤規則を照合した。F1-Pで本冊の旧版しか見ないと受理前のAが誤って配布可になり、受理後だけでは検出できない。
- [保守料](meter-controls.mjs)・[配布](folio-controls.mjs) の検算はメモの表と手動転記した変更条件・予測を使う。自由欄による書式変更、必須欄欠落時の確認、禁止操作などは審査票の記述評価を含む。実際の送信・保存の防止効果は未測定。
- [交換受付](evidence/ruling.log) は保存した回答を再採点して32/32。通常・追加とも各稿12配列一致、31試験を3回成功。今回モデルに再出題した範囲は保守料と手順書配布。

## 再開と残件

作業開始時の[一覧](evidence/initial.status) と [指紋](evidence/initial.sha256) は86件。[G2の確認](evidence/g2.log) は40件一致。今回の変更は g3/ の新設と STATUS.md 冒頭の追記。検証器の初回照合では、JSONに保存されない任意欄の undefined が差になった。該当しない欄を作らないよう採点側を修正し、保存した回答・採点原票に変更がないことを確認した。

リポジトリのルートで実行する。保存済み回答と審査を再計算し、再生成や上書きは行わない。

```sh
git status --short
node -v
shasum -a 256 -c g3/evidence/files.sha256
node --test g3/score.test.mjs
node g3/verify.mjs
```

[試験ログ](evidence/tests.log)・[検証器](verify.mjs)。個別の実行は node g3/keys.mjs、node g3/score.mjs、node g3/meter-controls.mjs、node g3/folio-controls.mjs、node g3/panel.mjs、node ruling/run.mjs check。差異発生時は原票・失敗例・指紋を保存し、別稿・別会話で通常、変更、障害例と交換受付を再確認する。

次は **G5 の実測準備** が可能。G4にはG1〜G3の合格が必要で、G2の経理判断待ちを解消せずに統合合格とは扱わない。統合後のJ08再採点は未実施。実製品・OS別の自然発動、費用・所要時間、未知課題での一般化、公式版との優劣、人間による正式受入は未判定。外部送信、実DB変更、製品設定変更、依存追加、共有配布は行っていない。

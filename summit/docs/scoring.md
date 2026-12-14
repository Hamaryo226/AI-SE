# 作成スキルと評価担当の試験手順

v0.16.29。N01〜N04は[実測票の手順](resources.md)で別途確認する。作成者、業務を実行する人、採点者の記録を分ける。採点結果は人間の判断材料として使う。[作成コマンド](../skills/ai-se-skill-factory/references/commands.md)と[対応比較](pairs.md)を併用する。

## 適用する版を識別する

- candidate で新規作成した本文8行目に草案版を記す。表示は `0.0.0-draft.` と、版表示を挿入する前の本文から計算したSHA-256の先頭20桁。本文が同じなら調整用設問だけを変えても表示は変わらない。試験対象の特定には最終本文、同梱物、設問の各指紋を使う。
- revise と verify-revision は versionReview で変更前と変更後の表示を返す。AI-SEの本文8行目にある版と稿を読む。表示がない、現行と同じ、または同じスキルの[履歴](../src/reviewed-labels.json)にある表示を再使用した場合に needsNewLabel が真になる。参照手順だけを変えた場合も、配布対象に加える前に本文の版表示の変更を edits に含め、変更後の同梱物で試験をやり直す。未収録の過去版との重複、版の新旧順や承認の有無は別に確認する。
- 版の判定は再計算し、保存済みの review.json の形式を保つ。v0.16.9の資料は対象の基準版と同梱内容が一致する場合に再照合できる。原本が変わった場合は旧記録を保管し、当時の検証版で照合した上で、新しい基準版の審査を別に実施する。
- 影響調査の回帰試験では、[改訂案](../evidence/inquiry/request.json)の変更を逆にたどり、v0.16.9に同梱された版表示0.16.7のスキルを復元する。[当時の同梱物の指紋](../evidence/revisions.json)と一致したら、一時フォルダーで現行の作成コマンドを使い、本文改訂と資料改訂の旧審査記録を再現する。現行の版表示0.16.19では、旧基準での作成を拒否し、新基準の審査記録を別の指紋で照合する。
- 例えば [参照手順だけの変更](../examples/pagination.json) は資料を比較するための試案。本文の版表示を残すため needsNewLabel は真。verify-revision の成功は指定の変更を再現できたことを意味する。採用時には人間の審査が必要。
- [回帰試験](../test/versioning.test.mjs)は初回作成、同じ版の再使用、参照資料だけの変更と、[作成支援の52項目](../evidence/factory-checks.json)を実行する。適用版の識別はAI-SEの配布用書式に対する確認で、他社スキルの必須書式を規定しない。

## 作成手順の改訂を再現する

v0.16.29に同梱した[作成手順](../skills/ai-se-skill-factory/SKILL.md)の版表示は0.16.27。v0.16.25の[旧本文](../evidence/priority/current.md)から、8行目の版表示と31行目の検算手順を変更した。選抜・並べ替えを伴う業務では、元の行を引き直して採用行と出力順を別々に検算し、件数だけでは判別できない誤りを反例で示す。

`node --test test/versioning.test.mjs` は旧本文と現行の参照資料3点を一時フォルダーに復元し、旧版の同梱物の指紋を確認する。v0.16.26の再評価資料にある[改訂依頼](../evidence/priority/request.json)を適用し、[差分](../evidence/priority/changes.diff)、[審査記録](../evidence/priority/review.json)、[調整用設問](../evidence/priority/development.json)と現行の全4ファイルがそれぞれバイト単位で一致することを確かめる。改訂後に同じ依頼を再適用すると基準版の不一致で拒否される。この試験では業務成績の向上や公開可否は判定しない。

## 版表示の履歴を照合する

[更新試験](upgrade.md)の旧9版で各15本を確認し、135件中119件から版表示を読み取った。v0.15.0の15本とv0.16.9の移行は表示がなく、配布版の番号で補わない。同じスキルの同じ表示をまとめた20件に、移行で見送った0.16.23と0.16.24を加え、計22件を収録した。移行ではv0.16.5に収録された「0.16.1 第3稿」から現行の「0.16.25」までの再使用を検出する。

同じスキルで一つの表示に異なる束が対応したのは、ai-se-skill-factory の「0.16.2」だけだった。履歴には配布順で後のv0.16.9を代表値として残した。どちらの束を基にしても同じ表示の再使用は検出する。

| 配布版 | 0.16.2 の束の SHA-256 |
|---|---|
| v0.16.5 | `cda8e65a04a3fbb1ec99bc031e0f4acd9946ebb41b190790d50b73f736789363` |
| v0.16.9 | `8bf929873ad98a2a33e30fc1011fb7cde7958d3d2ee63de29fb60f73974b9bef` |

旧9版のZIPを検証版の一つ上に置き、検証版の直下で `node tools/label-history.mjs ..` を実行する。[照合処理](../tools/label-history.mjs)は各ZIPを更新記録のSHA-256と照合し、旧版のコードを実行せずメモリー上で束の指紋を再計算する。作成手順の旧本文はv0.16.25のZIP内の原本とも照合する。見送った2案には別途固定した指紋を使う。履歴と一致した場合に版ごとの認識数、重複した表示の両指紋、履歴を出力する。旧ZIPなしでも `node --test test/retired-labels.test.mjs` で[再使用判定](../test/retired-labels.test.mjs)を追試できる。

## 試験計画の事後変更を検知する

正解表と [条件の例](../examples/conditions.json)を実際の試験内容・許可範囲に置き換える。実行にはNode.js 24を使う。下記は引数を表したもの。REVIEW_DIR は自動検出先と別の空の審査用フォルダー。

```text
node ai-se.mjs prepare CASES.json CONDITIONS.json REVIEW_DIR
node ai-se.mjs score CASES.json PLAN.json OBSERVATIONS.json PLAN_SHA256
```

1. 評価担当が prepare の返す planHash を、試行前に対象版とともに別の管理場所に保全する。PLAN.json は出力先の private/plan.json。試行担当には個別の依頼だけを渡す。
2. 実施後に評価担当が private/observations.json の各実行IDに観測を記録する。未測定を成功やゼロに置き換えない。初期状態、時間条件、権限、製品版は試験設計時の記録とも照合する。
3. PLAN_SHA256 に保全済みの64桁を指定する。採点時のファイルで指紋を採り直して代用しない。空白を含む計画全体が一致した場合のみ結果に verifiedPlanHash を返す。指紋は署名や実施証明にはならない。直接集計と旧来の計画ファイル指定も利用できるが、この照合は行われない。
4. 条件ファイルの項目は environment、model、permissions、start、variants。OSや製品版は environment に明示する。時間枠など付加条件は比較条件のIDと紐付けた試験記録に残す。未定義の条件、計画、割当の列や未知のオプションは拒否する。旧記録に追記していた場合は原本を保全し、指定形式と整合することを確認するまで判定を保留する。

## 集計の読み方

- report の trials は試行別の陽性数・陰性数と発動件数、率、作業失敗、規約違反を示す。各試行で陽性の発動率95%以上、陰性の誤発動率5%以下、失敗・違反なしが必要。スキルなしの発動件数、率と目標判定は null。合算値では判定しない。
- comparisons の metrics は業務成否、規約遵守、旧版との発動正誤について、完全対数、比較元・候補の正答数、純増を示す。各指標の後退・改善・両方誤答を regressed、improved、wrongBoth から追える。regressionCount は比較元と指標ごとの後退の合計。regressedTrials は同じ条件・設問・試行番号の重複を除いた試行数。[試験例](../test/trial-metrics.test.mjs)では35件が7試行に対応した。
- 新旧で同じ誤発動を繰り返すと後退0でも課題が残る。各試行で陽性20件中19件発動、陰性20件中1件誤発動の場合、他の条件を満たせば score は人間の審査に進める。一方、発動の正誤を対象にした pairs は両方誤答が残るため hold を返す。どちらも自動承認しない。全件の成否を確認し、重大な見逃しを平均値で相殺しない。

## 倉庫の超過保管料を題材にした評価担当の追試

独立した出題担当が[設問](../evidence/evaluator/task.md)と[正解](../evidence/evaluator/expected.json)を作成し、[入力の指紋](../evidence/evaluator/inputs.sha256)を固定した。評価担当3人には正解を渡さず、4原票、役割と比較仕様、設問だけを指定。分類・数値の全12回答が正解と一致し、pairs の実行結果も一致した。

| 原票 | 比較結果 | 判断 |
|---|---|---|
| [1](../evidence/evaluator/case1.json) | 予定12件のうち8対。旧新とも5件正答、改善2件、後退2件 | 欠測4件、両方誤答1件と後退を保留 |
| [2](../evidence/evaluator/case2.json) | 3件すべて欠測、0対 | 正答数・率・純増は算出不能 |
| [3](../evidence/evaluator/case3.json) | 5対で旧3件、新5件正答 | 比較成立。配布は未承認 |
| [4](../evidence/evaluator/case4.json) | 新旧の試行条件が不一致 | 比較を拒否 |

[第1票](../evidence/evaluator/judge1.json)と[第2票](../evidence/evaluator/judge2.json)で3回答の説明各4件と別の調整用例各1件を検算し、15件すべてで両者が合格とした。担当は全員サブエージェント。閲覧範囲は指示で分けた。製品の自動発動、人間の受入、他の作成手順に対する優位性は未判定。公開後の課題は回帰専用とする。

```sh
node --test test/evaluator.test.mjs test/plan-pin.test.mjs test/trial-metrics.test.mjs test/versioning.test.mjs
```

固定した回答の再採点とCLIの再実行を行う。新しいモデル回答の生成は含めない。

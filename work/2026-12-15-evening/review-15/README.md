# 全行未分類だった残り15試験の再確認

[前段の重点81試験](../priority/README.md) ｜ [全521試験と残件](checks.json)

今回追加したのは延べ92組。候補の521試験すべてで最低1行の出典を特定した。うち287試験に計935組の未分類が残る。検査の網羅性・独立性は別途確認する。

## contracts

- 12 13 22 25 32 33 34行　例外指定　重複・不正な識別子ごとに例外の名前を指定
- 26行　試験内指定　拒否後の履歴1件
- 35行　保存結果と定数　保存票の入力5・準備4・保留1件
- 44 45 46 47 49 50 51 53 54 55 58 59 60行　静的　API仕様、応答、番号桁数、法人・支店・セッションに関する記述の照合。実通信は未確認

## pairs

- 21行　手計算　4対で旧2、新3。C後退、E欠測で保留
- 25 149行　前後比較　入力の変更なし
- 27行　順序不変性　旧側の逆順で同じ実装を再実行
- 35 36 37 38 45 46 48 49 95 137 147 148 150 158 159 160行　試験内指定　欠測時と全誤答の違い、公開不可、終了値、出力禁止文字列
- 47行　入力照合　両側誤答の一覧を元の全ケースと比較
- 65 156行　例外指定　65は任意の例外、156は停止文言も指定
- 87 88 91 92 93 94行　別計算　入力の添字・真偽列から4分類、欠測、件数、率、状態を計算
- 138行　同一実装　CLIと同じpairsの結果を参照。指紋は例題ファイルから取得

## priority

- 13行　固定指紋　保存した再照合資料の指紋
- 14 15 16行　台帳整合　版と変更前後の資料から得た指紋を照合
- 17 18 20 21 22 23行　保存結果と定数　失敗ID、合格数、配分数、実機未実施、受入保留、公開未許可
- 19行　前後比較　変更前後で配分一致
- 27 29行　例外指定　空ディレクトリと同名別ZIPの拒否文言

## relay-receivers

- 20 71 79行　固定指紋　旧資料または再構成した草案を保存指紋と比較
- 32 49 52 53 57 82 83 90 109 121 124 125 129行　試験内指定　版・回答キー・合否・記述長と異なる記述数を指定。文章の妥当性は別審査
- 36 93行　別計算　草案から絞り込みと整列で回答キーを再構成し、公開不可等を指定
- 51 123行　保存結果との一致　保存した回答を当時の正解表と比較
- 85 89 105 113行　前後比較　版と仕様指紋などの変更点を区別し残りの内容を比較

## 未分類の多い順

- test/core.test.mjs　11試験、延べ46組
- test/deploy.test.mjs　9試験、延べ41組
- test/duties-cli.test.mjs　8試験、延べ40組
- test/relay-independent.test.mjs　11試験、延べ40組
- test/build.test.mjs　4試験、延べ39組
- test/plan-pin.test.mjs　6試験、延べ35組
- test/distribution.test.mjs　11試験、延べ32組
- test/evaluator.test.mjs　6試験、延べ26組
- test/resources.test.mjs　9試験、延べ25組
- test/office.test.mjs　7試験、延べ23組
- test/project-isolation.test.mjs　8試験、延べ22組
- test/conflict-audit.test.mjs　7試験、延べ21組
- test/lab.test.mjs　8試験、延べ21組
- test/transfer-audit.test.mjs　4試験、延べ21組
- test/migration-audit.test.mjs　3試験、延べ20組
- test/reference-revision.test.mjs　3試験、延べ20組
- test/sample-review.test.mjs　5試験、延べ20組
- test/trace.test.mjs　3試験、延べ18組
- test/office-field.test.mjs　4試験、延べ17組
- test/deploy-audit.test.mjs　8試験、延べ16組
- test/relay-routes.test.mjs　6試験、延べ16組
- test/relay-revision.test.mjs　3試験、延べ15組
- test/control-regression.test.mjs　8試験、延べ14組
- test/office-regression.test.mjs　7試験、延べ14組
- test/recheck-ids.test.mjs　2試験、延べ14組
- test/routing-cases.test.mjs　3試験、延べ14組
- test/trial-metrics.test.mjs　5試験、延べ14組
- test/dependencies.test.mjs　8試験、延べ13組
- test/hook-coverage.test.mjs　5試験、延べ13組
- test/impact-score.test.mjs　5試験、延べ13組
- test/revision.test.mjs　1試験、延べ12組
- test/affiliation.test.mjs　5試験、延べ11組
- test/field-coverage.test.mjs　3試験、延べ11組
- test/install-check.test.mjs　4試験、延べ11組
- test/office-pair.test.mjs　4試験、延べ11組
- test/proposals.test.mjs　3試験、延べ11組
- test/score-binding.test.mjs　5試験、延べ11組
- test/approval.test.mjs　3試験、延べ10組
- test/cache.test.mjs　6試験、延べ10組
- test/inquiry.test.mjs　3試験、延べ10組
- test/assessment.test.mjs　5試験、延べ9組
- test/duties-integration.test.mjs　3試験、延べ9組
- test/duties-matrix.test.mjs　3試験、延べ9組
- test/story.test.mjs　4試験、延べ9組
- test/relay-basis-audit.test.mjs　4試験、延べ8組
- test/conflicts.test.mjs　3試験、延べ7組
- test/relay-preflight.test.mjs　2試験、延べ7組
- test/results.test.mjs　1試験、延べ7組
- test/evaluation.test.mjs　2試験、延べ6組
- test/install-audit.test.mjs　3試験、延べ6組
- test/integration.test.mjs　4試験、延べ6組
- test/skills.test.mjs　2試験、延べ6組
- test/quay.test.mjs　1試験、延べ5組
- test/windows-office.test.mjs　2試験、延べ5組
- test/boundaries.test.mjs　3試験、延べ4組
- test/decision.test.mjs　1試験、延べ4組
- test/hook-assurance.test.mjs　1試験、延べ4組
- test/json-preview.test.mjs　1試験、延べ4組
- test/routing.test.mjs　1試験、延べ4組
- test/continuity-audit.test.mjs　2試験、延べ3組
- test/field-witness.test.mjs　3試験、延べ3組
- test/office-field-audit.test.mjs　2試験、延べ3組
- test/transfer-check.test.mjs　2試験、延べ3組
- test/document-links.test.mjs　1試験、延べ2組
- test/duties-independence.test.mjs　1試験、延べ2組
- test/field.test.mjs　1試験、延べ2組
- test/relay-delta.test.mjs　1試験、延べ2組
- test/witness.test.mjs　1試験、延べ2組
- test/codex-readiness.test.mjs　1試験、延べ1組
- test/relay-detail.test.mjs　1試験、延べ1組
- test/report-location.test.mjs　1試験、延べ1組

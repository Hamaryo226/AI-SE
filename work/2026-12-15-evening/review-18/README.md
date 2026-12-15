# v0.16.42　夜の試験別索引

[全521試験の行別検査式と出典](checks.json) ｜ [前段](../review-15/README.md)

対象8ファイルで延べ257組の根拠を追記。延べ3,126組のうち未分類は678組、該当223試験。全行未分類は0試験。件数は試験と検査行の組で、独立な品質条件の数ではない。

## core　34行・延べ46組

- 32 37 38 41 44 46行　試験内指定　別送信・依存追加・署名期限を含む保留、検証済み、拒否の区別
- 51 52 53 54 89 185行　試験内指定　許可対象で応答が空、保護対象は拒否、正常JSONの事後通知なし
- 63 183行　禁止文字列　既知の識別語が出力に含まれないことのみ確認
- 75 82行　構造検査　変更数の下限とHookのパス。実製品の登録は対象外
- 76 97 112 173行　前後比較　事前設定、配布元、個人ファイルの内容と照合
- 86 122 125 128 216行　実行結果　CLI・Hookプロセスの終了値を直接指定
- 114 170行　試験内指定　復旧した旧本文と削除済みパスの不在
- 129行　同一実装　配布と同じモジュールのdoctorを参照
- 141行　ファイル照合　生成したSKILL.mdの指紋と結果を照合
- 147 148 152行　試験内指定　違反注入前後の目標達成とトークン平均の欠測
- 213 214行　試験内指定　欠番R02、未完了TC-1

## deploy　26行・延べ41組

- 56 58 61 62 63 65 69 71行　実行結果　計画の配置先と再作成、指紋違い、適用・解除の終了値
- 64 70 72 81 90 99 104 111 129 143 147 165行　前後比較　適用前・復旧後のスナップショットまたは元設定との一致
- 67行　同一実装　直接配置の再計画が追加なし
- 85 163行　試験内指定　空の配置先と利用者の編集を指定
- 136 142行　故障注入の成立　先行案件の台帳が変化し故障分岐を通ったことを確認
- 146行　台帳整合　同梱doctorの版を操作別の想定値と比較

## distribution　15行・延べ32組

- 69 75行　故障注入の成立　規約が事前値から変化、故障注入の実行フラグ
- 76 98 112 114 122 201行　前後比較　失敗・更新・復旧前後のファイル状態を比較
- 79 80行　台帳整合　操作別の導入有無・版と診断の一致
- 96 107 108 187 188行　試験内指定　利用者の追記・個人メモの保持と非配布、再試行で変更なし

## build　29行・延べ39組

- 12 26 47 48 51 56行　出力整合　設定キー重複、ソース一覧、参照先と設定値の照合
- 19 20 21 22 27 28 29 45 49 52 54 55 65 69 70 71 72 73 74 75 76 77 78行　静的　ビルド記述、Java、JSP、Vueの文字列とファイル数。実コンパイルや画面動作は含まない

## lab　21行・延べ21組

- 16 17行　入力照合　同じ会員番号の2法人でキーが異なる。キーの絶対値は未指定
- 21 71 111行　入力照合　行頭8桁、担当者、切戻し結果を元の入力と照合
- 34 37 38 102 113 124 126 127 128 129 185 186行　試験内指定　保留、代替番号の固定長本文、受領、空配列、差異種別、申請可否を指定
- 51 109 110行　同一実装　索引の有無、分割と一括、再実行の同値性。共通誤りは別検査
- 179行　前後比較　再申請に別の参照が付くことを確認

## plan-pin　11行・延べ35組

- 30 31 34行　実行結果　起動エラーなし、呼出側指定の終了値、拒否時の標準エラーあり
- 41 42行　入力の指紋　計画の実バイトと課題列のJSON表現をハッシュ化
- 61 98行　試験内指定　旧出力に計画指紋なし、指紋を渡さない採点の審査可を確認
- 64 65行　同一実装　同じCLIの旧経路との結果比較に指紋を追加
- 73 102行　入力照合　固定指紋を出力と照合。空白追加だけならJSONとして等価

## project-isolation　10行・延べ22組

- 38行　台帳整合　版の定数と観測値の照合
- 79行　前後比較　変更後の規約読込結果を開始時と比較
- 23 24 41 44 46 47 49 137行　試験内指定　状況別の判断・理由、件数、禁止ツール、番号、引継ぎ先、旧仕様の未確認表示を指定

## conflict-audit　10行・延べ21組

- 22行　準備条件　変形前の文字列があることを確認
- 61 83 97 116 124行　試験内指定　双方の競合C8、確認先の変更前後の保留と準備可を指定
- 65 134行　前後比較　入力ファイル群が不変
- 131行　ファイル照合　保存後バイトの指紋
- 133行　入力照合　合意版と出力を同一の展開関数で比較

## 未分類の多い順

- test/duties-cli.test.mjs　8試験・40組
- test/relay-independent.test.mjs　11試験・40組
- test/evaluator.test.mjs　6試験・26組
- test/resources.test.mjs　9試験・25組
- test/office.test.mjs　7試験・23組
- test/transfer-audit.test.mjs　4試験・21組
- test/migration-audit.test.mjs　3試験・20組
- test/reference-revision.test.mjs　3試験・20組
- test/sample-review.test.mjs　5試験・20組
- test/trace.test.mjs　3試験・18組
- test/office-field.test.mjs　4試験・17組
- test/deploy-audit.test.mjs　8試験・16組
- test/relay-routes.test.mjs　6試験・16組
- test/relay-revision.test.mjs　3試験・15組
- test/control-regression.test.mjs　8試験・14組
- test/office-regression.test.mjs　7試験・14組
- test/recheck-ids.test.mjs　2試験・14組
- test/routing-cases.test.mjs　3試験・14組
- test/trial-metrics.test.mjs　5試験・14組
- test/dependencies.test.mjs　8試験・13組
- test/hook-coverage.test.mjs　5試験・13組
- test/impact-score.test.mjs　5試験・13組
- test/revision.test.mjs　1試験・12組
- test/affiliation.test.mjs　5試験・11組
- test/field-coverage.test.mjs　3試験・11組
- test/install-check.test.mjs　4試験・11組
- test/office-pair.test.mjs　4試験・11組
- test/proposals.test.mjs　3試験・11組
- test/score-binding.test.mjs　5試験・11組
- test/approval.test.mjs　3試験・10組
- test/cache.test.mjs　6試験・10組
- test/inquiry.test.mjs　3試験・10組
- test/assessment.test.mjs　5試験・9組
- test/duties-integration.test.mjs　3試験・9組
- test/duties-matrix.test.mjs　3試験・9組
- test/story.test.mjs　4試験・9組
- test/relay-basis-audit.test.mjs　4試験・8組
- test/conflicts.test.mjs　3試験・7組
- test/relay-preflight.test.mjs　2試験・7組
- test/results.test.mjs　1試験・7組
- test/evaluation.test.mjs　2試験・6組
- test/install-audit.test.mjs　3試験・6組
- test/integration.test.mjs　4試験・6組
- test/skills.test.mjs　2試験・6組
- test/quay.test.mjs　1試験・5組
- test/windows-office.test.mjs　2試験・5組
- test/boundaries.test.mjs　3試験・4組
- test/decision.test.mjs　1試験・4組
- test/hook-assurance.test.mjs　1試験・4組
- test/json-preview.test.mjs　1試験・4組
- test/routing.test.mjs　1試験・4組
- test/continuity-audit.test.mjs　2試験・3組
- test/field-witness.test.mjs　3試験・3組
- test/office-field-audit.test.mjs　2試験・3組
- test/transfer-check.test.mjs　2試験・3組
- test/document-links.test.mjs　1試験・2組
- test/duties-independence.test.mjs　1試験・2組
- test/field.test.mjs　1試験・2組
- test/relay-delta.test.mjs　1試験・2組
- test/witness.test.mjs　1試験・2組
- test/codex-readiness.test.mjs　1試験・1組
- test/relay-detail.test.mjs　1試験・1組
- test/report-location.test.mjs　1試験・1組

# G1　日次の契約照合と全法人停止

2026年12月15日　担当・実行確認 Codex ／ macOS arm64、Node.js v24.22.3 ／ [台帳](../STATUS.md)・[完了条件](../ROADMAP-GOAL.md)・[観測表](../cross-review/observations.md)

**G1 合格。** 対象は 871f47845758076e4bc77951b59558d6d4ff6b71 上の隔離候補 G1-1。架空データ、同期・メモリー内の模擬先に限定。独立した人間の確認は未実施。

## 証拠と判定

[基準出力](evidence/baseline.json) は既存の [再点検結果](../cross-review/result.json) と同一。[基準試験](evidence/baseline.log) は5/5。契約差2件でも個別は双方 READY。固定版での全体停止・受領は未確認。別案の WRONG_OWNER と受領0件はこの判定に流用していない。

|試行|停止なし G1-0 の開始／受領法人／明細|G1-1 の開始／受領法人／明細|G1-1 の照合|
|---|---|---|---|
|正常日次|2／2／5|2／2／5|A 3件10,509円、B 2件6,100円。全5件16,609円、全本文一致|
|T28|2／2／4|2／2／4|既存4件の法人・新旧番号・本文一致。Aの新規 K0102（123400001234）だけ HOLD、ID_MAP_REQUIRED、本文 null。受領明細にも混入なし|
|T30 作成時|2／2／5|0／0／0|K0001・K0005の差2件。候補を公開せず停止|
|T30 直前|2／2／5|0／0／0|正常5件を作成後に交換。再読込で同じ2件の差、Bも開始前に停止|

[修正前実測](evidence/red.json)・[失敗ログ](evidence/red.log) は正常とT28が通り、T30の2試験が失敗（終了1）。[修正後実測](evidence/green.json)・[成功ログ](evidence/green.log) は同じ4試験が成功（終了0）。[再現ログ](evidence/replay.log) 末尾の真偽値は観測表の列順。各試行内で判定し、反復は加算しない。

## 経路と差分

- [独立原票](original.mjs) は [D05・D06](../member-system/03-detail-design.md) と [T28・T30](../member-system/test-cases.md)、[検算表 §1](../member-system/work/04-regression.md) から固定。18桁本文は手入力で、移行・整形関数を使わない。
- [実行器](run.mjs) は毎回 [ridge v0.16.35](../ridge/lab/model.mjs) の fixture と migrate で旧CSVから再構成。[シナリオ](../member-system/scenarios.json) からT28は新表だけに1件、T30は移行前に同額1件を追加。A・01の旧00001234と00005678に対応する新番号だけが交換されたことを表全体で検査する。
- [候補](day.mjs) は ridge の NumberMap と partnerRecord の実出力を契約単位で原票に照合する。日次は詳細設計の契約順で [dispatch の packets](../dispatch/day.mjs) に渡す。旧表の所属・契約、対応件数、日付、世代も確認。直前は再読込して原票および内部保持した作成時の全件と照合する。[停止なし版](evidence/unguarded.txt) からの[差分](evidence/guards.diff)は2か所の停止処理。停止なし版は試験用に作った比較対象。
- [試験](day.test.mjs) では events が交換・読込・作成の順、prepared が作成時の明細、differences が原票と実測の対。starts は引渡し関数入口、receipts は模擬先の受領時に別々に記録する。1法人1包で、lineCount は受領明細数。
- [開始時の差分一覧](evidence/initial.status)・[開始時の指紋](evidence/initial.sha256) は39ファイル。今回の変更は g1/ 新設と STATUS.md 冒頭への追記のみ。他38件の指紋と、追記7行を除いた台帳の指紋は開始時と一致。固定版、過去の証跡、既存差分を保持した。

## 実行と再開

リポジトリのルートで実行。最初の2行で基準を確認し、続く2行を停止処理追加の前後で実行した。

```sh
node cross-review/check.mjs
node --test cross-review/check.test.mjs
node g1/run.mjs
node --test g1/day.test.mjs
```

再開時は次の順に確認する。[再現手順](replay.sh) は停止なし版を一時ディレクトリに復元し、意図した2失敗と修正後の成功、保存明細との一致を確認する。環境情報は比較から除く。保存証跡は上書きしない。

```sh
git status --short
node -v
shasum -a 256 -c g1/evidence/files.sha256
sh g1/replay.sh
```

不一致時は変更箇所を特定し、別候補で再試験する。次は **G2**（試験分類、会員52件の初期条件、誤りを混ぜた検出試験）。G3・G5の準備も可能。G4はG2・G3合格後。経路交換、並行変更、再送・復旧、実環境での動作は今回の判定外。実送信、実DB変更、製品設定変更、依存追加、共有配布は未実施。会員52件全体の判定は変更せず、正式受入は保留。

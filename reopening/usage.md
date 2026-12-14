# 後任が読取照合できる範囲を確認する

[検証結果](README.md) ｜ [入力の例](example/plan.json) ｜ [時点ごとの入力指紋](evidence/records.sha256) ｜ [判定](reopen.mjs)

## 再現する

ZIP の SHA-256 を別途保管した値と比較し、検証専用の空の場所に展開する。リポジトリ直下または展開先の直下から Node.js 24 で実行する。追加インストール不要。

```text
node reopening/run.mjs check
node reopening/run.mjs example
node reopening/run.mjs report
node reopening/run.mjs pack recheck.zip
```

check は同梱した v0.16.20 試験資料から v0.16.19 検証版と再改訂案を一時領域に展開し、配布資料と回答を再照合、6回答を再採点し、回帰試験を3回実行して保存結果と比較する。モデルへの再出題や製品設定の変更は行わない。example は3時点の判定、report は再計算した集計と明細を出力する。pack には未使用の出力名を指定する。

## 個別に照合する

次は合成資料に対する1行のコマンド。最後の時点に保留があるので、判定結果が表示されて終了値2になる。

```text
node reopening/run.mjs inspect reopening/example/plan.json 0551018619a0f098992fe321e98cfdc85bf37f5afdcc743a2720fd6e851e9a35 reopening/example/S1.json dacd635002af28aaeb47532df39c3837da567e69a4b44feb4a04132f7d758dfc reopening/example/S2.json ee8f4f004567122841ba5343651656c53d40a7d18f8d927f171b3aabbd528f62 reopening/example/S3.json 76dfa69037dffaa64065ef48b729986cbf0a7a81720d352c3168e5ae2ffb4bc4
```

inspect の引数は、最初に中断時台帳のパスと SHA-256、その後に現況票のパスと SHA-256 を古い順に1組以上。各票は UTF-8 JSON。照合対象は承認されたローカルの合成資料に限り、個人情報や顧客情報、認証情報は入れない。ファイル名や識別子も記録可能な仮名とする。ファイルは各8 MiB以内、合計32 MiB以内、現況票は最大100点。検査時は編集を止める。入力の指紋は照合前に保全した別の台帳から渡す。改変後のファイルから再取得して整合扱いにはしない。

| 終了値 | inspect の結果 | 後任の対応 |
|---|---|---|
| 0 | 最新時点の全項目が照合候補 | 対象と読取権限を別途確認する |
| 2 | 最新時点に一部保留あり | 同時点の rows で inspect が true の項目だけを読取照合の候補にする |
| 1 | 入力や資料に問題があり照合できない | 取得元、対象、履歴の不足を確認する。過去の判定で代用しない |

実行権限は一切移らない。出力の execute と approvalTransferred は常に false、humanAcceptance は pending。全時点を返すので、古い照合可否を最新版へ流用しない。

## 資料を読む

- [中断時台帳](example/plan.json)の project と story は案件・ストーリー。items は項目ID、担当 owner、基準版 base、差分 patch、依存する項目IDの配列 needs、中断時の区分 category。base と patch は同じ単位の SHA-256。差分なしは null。合成例では版IDと差分欄の本文をそれぞれ改行なしの UTF-8 として計算した。
- issues は照会起点の id、対象項目 target、照会先 owner、解除条件ID condition。初めは全件未解消。ID は40文字以内、先頭は英大文字、以降は英大文字・数字・ハイフン。担当者と照会先は同じ規則の小文字版。各IDは対象と対応を変えずに保つ。
- [現況票](example/S3.json)の project と story は中断時と一致が必要。current は当該時点の全項目で、category の代わりに結果の把握状況 outcome（known または unknown）を記録。重複案は全行残す。欠落・不明・変更・重複・循環はその項目と中断時に依存していた下流を保留する。計画外項目は自動追加せず inventoryHolds に記録する。
- answers は当該時点までの全受信簿。各回答には一意な id、project、story、起点 issue、target、owner、condition、base、訂正元 replaces、解消状況 state（closed なら解消、open なら未解消）が必要。受信順に記録し、初報は replaces が null、訂正は同じ起点の直前の有効な回答IDを記録する。訂正で元の承認を撤回できる。自然文での条件成立を自動判定しない。
- 案件・ストーリー違い、未登録起点、別版の回答は対象外として excluded に件数を返す。回答IDは同一案件・ストーリー内で版をまたいで一意とする。異なる案件を混ぜない。起点と版が同じで対象・照会先・条件が違えば mismatch、訂正元がつながらなければ discontinuous として該当起点を保留する。先に届いた訂正を並べ直して有効にしない。訂正元不明、分岐、二重初報は業務責任者に戻し、原本の保全を続ける。
- register は照会起点別の有効な回答履歴と解消状況。rows の issues は未解消起点、conflicts は現況不一致の原因項目。どちらも全ての下流に伝播する。各項目の中断時の区分は判断材料として保持する。版や前提が変わった項目の新しい影響区分は再調査する。
- 各時点で現況は採り直す。受信簿は前回分を先頭に保持して追記し、過去行が欠落・改変されていれば全体を停止する。単票での末尾欠落、全時点で共通の欠落や、最後の時点以降に届いた撤回の有無は自動検出できない。正式な受信簿の終端と取得時点、回答者・担当の本人性、履歴を訂正する権限を別に照合する。

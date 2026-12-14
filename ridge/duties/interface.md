# 分担案の操作確認　試験インターフェース

Node.js 24 標準。統合版の検証用コマンド。実行、承認、製品の設定変更を行わない。

    node ai-se.mjs duties check DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC PLAN PLAN_SHA256

DIR から SPEC までは relay の template と同じ。PLAN は JSON で、format が ai-se/duties/v1、specSha256 が SPEC のファイル全体の SHA-256、assignments は各送付元について1件以上の分担を含む空でない配列。各行のキーは role、actor、item、operation のみ。送付元の役割ID、対応する担当ID、spec.items に含まれる対象IDを指定する。同一の役割・対象・操作の重複は不可。複数項目、同じ対象で異なる操作は可。変更系操作は対象の owner と actor が同一の場合のみ。PLAN_SHA256 は別管理の基準。検査時に再採番しない。

- 参照・分析限定の13役割は read、analyze のみ。
- database は read、design、isolated-test。
- backend と frontend は implement（変更系）、isolated-test。
- test-designer は design-test、isolated-test。
- reviewer は read、isolated-test。
- infrastructure は propose-config、edit-local-config（変更系）。
- sre は read、isolated-measure。
- writer は edit-copy（変更系）。
- skill-designer は create-candidate（変更系）。
- skill-evaluator は evaluate-synthetic。
- skill-maintainer は revise-candidate（変更系）。

操作名の完全一致が必要。配列の全行が一致した場合のみ終了値0で status は consistent。役割範囲外の操作や変更系の所有者違いは終了値2で hold。不正資料、入力不一致、担当違い、重複、欠落などは終了値1で invalid。いずれも標準出力JSON1件、executionAllowed・approvalTransferred・startNextSprint は false、humanAcceptance は pending。ログに入力値やパスを出さない。エラーの具体的コードや件数を本仕様で固定しない。

## 補足条件と草案の照合

分担は1〜10,000件、ファイルは4 MiB以内。空の操作名と128文字（UTF-16単位）を超える操作名は形式不正。変更予定者が reviewer、test-designer、qa、security の担当、または要約に登録されたレビュー担当でもある場合は保留する。納品確認・スキル評価の担当者が同じ対象の差分の所有者または変更予定者なら、行順にかかわらず保留する。別項目に対する判定には適用しない。送付元に含まれない受け手のIDも照合する。人間の確認先との兼任、受け手と送付元の同一性、他の独立性条件は既存の relay も検査する。

    node ai-se.mjs duties preflight DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC PLAN PLAN_SHA256 FOLDER RECORD_SHA256

FOLDER は relay で保管した草案のフォルダー。RECORD_SHA256 は事前に別管理した relay の元計画の指紋であり、分担案とは異なる。照合の基準は同梱の relay が出力する形式を用いる。元計画を単に別のインデントで再保存すると指紋は一致しない。

分担が保留なら草案を読まずに終了する。草案に不整合があれば hold、構造や対象資料が不正なら invalid。比較指紋を計算できないとき drafts.unchanged は null。元計画と異なるときは false。設計承認待ちの経路があれば preflight は保留する。check は権限の照合だけを行うため、承認待ちの件数を withheld で返す。未完試験と独立再確認の残件は履歴から集計する。受入草案がなくても drafts.outstanding に残り、件数があっても分担・草案の一致は成立しうる。最終判断は人間が行う。

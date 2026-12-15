# G4 別担当によるZIP再現

2026-12-15 JST、独立検証担当 g4_reproduce（AI）。判定は **ローカル再現・既存回帰・追加試験に合格**。対象は AI-SE-0.16.41-preview.zip（SHA-256 `170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f`）。

リポジトリ直下で `bash g4/independent/reproduce.sh`。既存の証跡を保全するため、初回の検証後に出力先を毎回新規の一時ディレクトリへ変更した。開始時に表示される Evidence のパスで run.log と各結果を確認する。Node v24.22.3、macOS arm64。空の一時領域に候補ZIPだけを展開し、HOME・TMPDIR も分離。旧版 0.16.35 は更新元に限り使用した。最後の inventory.mjs と confirm.mjs は今回、同じ展開先で本体の実行後に別途実行し、再現用スクリプトの末尾にも追記した。

- [run.log](run.log)・[pack.json](pack.json) — 567ファイル。再梱包時に89試験ファイルの521件を3回実行し、同梱記録に照合。cmp で再作成ZIPが元とバイト単位で一致。
- [regression.tap](regression.tap)・[confirm.json](confirm.json) — さらに全521件を実行。失敗・取消・スキップ・TODOは全て0。試験名と順序のハッシュも3回と一致。G4追加試験は192・193番。
- [g1.json](g1.json) — T30正常5明細、T28は4明細と1件保留。作成時・直前の入替はいずれもK0001とK0005を検出し、開始・受領とも0。
- [mutations.tap](mutations.tap)・[children.json](children.json) — hook、lookup、paymentの故障注入で狙った1件のみ失敗。注入前後は全通過。13件36条件、T30の2段階を含む14試行すべて合格候補。
- [inventory.json](inventory.json) — 15本の本文名・版・同梱物ハッシュと24役割の固有見出しを確認。同梱の版履歴と同一スキル・同一版で異なる内容は0。作成指針のみ新しい版0.16.40。旧全ZIPからの履歴再構築は対象外。
- [hooks.json](hooks.json) — 模擬入出力をCodex 24件、Claude 21件、Copilot 21件で確認。
- [deploy.json](deploy.json)・[upgrade.json](upgrade.json) — 7構成、3方式、28配置先で同一内容、再配置変更0、解除後に原本一致。旧版からの単体・一括更新、復帰、既存設定保全、ロック、最終台帳の変更失敗時の7件復元・再試行を確認。管理情報を除く更新差分は作成指針本文のみ。

架空データと一時ファイルのみ。製品起動、実環境設定の変更、外部送信、実DB、依存追加、配布は行っていない。J08の再採点、製品実測、人間の承認はこの判定に含まない。

再実行用スクリプトも新規領域で終了コード0を確認し、初回のJSON結果8ファイルと全件バイト一致した。

# AI-SE v0.16.6　専門役割と引き継ぎの検証

2026年12月14日 ｜ 対象は [v0.16.5 統合検証版](../preview/README.md) ｜ **差し戻し、正式受入前**

物流倉庫の架空業務を24役割に割り当てた。3回の回答のうち **71/72件が適合**。数値・IDの結論欄は全件一致したが、スキル評価担当の1回答で本文の正答数に誤りがあった。重大な判断に関わるため、当該役割の審査を保留した。試験を通すために元の回答や配布版は変更していない。

[判定一覧](evidence/results.json) ｜ [集計の検証](study.md) ｜ [受け手と役割](routes.md) ｜ [項目別の競合](delta.md) ｜ [再現記録](evidence/local.json)

## 交代時にどこまで確認できるか

[会員管理の例](examples/report.json)は表示用の会員番号の訂正を3版まで追跡する。表示処理 DISPLAY の重複案と、これに依存する帳票 PRINT を保留し、独立した用語表 TERMS だけを読み取り確認の対象にした。実帳票 TC-05 と修正後の独立レビューは未実施。試験実施者5欄は全て不明のまま。QAの割当から実施者を推定しない。

Node.js 24の標準機能を使用する。検証ZIPを新規フォルダーに展開し、preview と relay が並ぶ場所で実行する。以下は読み取りのみ。最初の2行は保留を意味する終了値2が正しい。

```sh
node relay/run.mjs inspect preview/examples/story preview/examples/story/history.json relay/examples/checkpoint.json 69e72a0f66874dcadd4f69ba9aef33b7a5356ac93017cbb53353120895114f81 relay/examples/plan.json relay/examples/observed
node relay/pairs.mjs relay/examples/comparison.json
node relay/study.mjs report
node relay/verify.mjs check
node relay/verify.mjs pack copy.zip
```

check は統合版の全ファイルと引き継ぎ試験の対象一覧を照合し、引き継ぎの回帰を3回実行して保存結果と比較する。採点の再現には保存したサブエージェントの回答・審査票を使う。実製品の起動や再回答は行わない。統合版の試験一式は別に `node preview/tools/verify.mjs` で実行できる。pack の出力は新規ファイルに限る。未署名のため、取得元と別に確認した指紋も照合する。

## 担当交代の手順

1. 案件ごとに参照を許可された場所で[訂正履歴の例](../preview/examples/story/history.json)と同形式の台帳を管理する。対象ファイル、差分、レビューと試験の証跡、上位規約が必要。既存の `node preview/ai-se.mjs checkpoint DIR HISTORY NEW.json` で中断時の要約と指紋を作る。ここだけは新しい要約ファイルを書き込む。元資料と指紋は管理者が別に保全する。
2. [割当例](examples/spec.json)を参考に、checkpoint に要約のSHA-256、senders に参加する送付元の役割名、actors に送付元と必須の受け手の仮IDを指定する。同一担当には同一の仮IDを使う。sources は要約の sources と同じ順序でファイルごとの項目IDを1個ずつ並べる。該当項目は変更担当、基準ファイルのハッシュ、最新の未適用差分全体のハッシュが一致する必要がある。[items](delta.md) は補助資料も含め最大1万項目。対象の分割と依存の完全性は担当者が確認する。
3. `node relay/run.mjs template DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC` を実行する。packets の各キーが専用フォルダー FOLDER 内のファイル名、値がそれぞれのJSONの雛形。各 sections に当該受け手が必要な内容を1欄2,048文字以内で記入する。確認不能な事実は未検証と明記する。独立確認者には実装者の合否判定を渡さない。個人情報・顧客情報・認証情報を含めない。草案は送付されない。
4. `node relay/run.mjs record DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC FOLDER` が照合した計画をJSONで出力する。人間が内容・対象版・引き継ぎ先を点検し、別の保管先の新規ファイル PLAN に保存する。計画の指紋は `node relay/run.mjs hash PLAN` で取得し、変更されない別経路で後任に渡す。受け取ったファイルから再計算した値だけでは差し替えを検知できない。
5. 後任は template の current を基に、確認時点の項目一覧を [current.json](examples/observed/current.json) として FOLDER に用意する。現況は独立に確認する。中断時の一覧をそのまま現況として使わない。未確認欄は空のまま、結果不明は unknown とし、同じ箇所の複数の案は別々の行に残す。FOLDER に許されるのは登録した草案と current.json のみ。
6. `node relay/run.mjs inspect DIR HISTORY CHECKPOINT PLAN_SHA256 PLAN FOLDER` で再照合する。inspect は読み取り確認可能な項目、hold は保留した項目とその理由、withheld は設計承認待ちの宛先。attention は元の要約の残件を数える。failedOrFlaggedByVersion は各仕様版内の全試行で不合格または指摘を受けた試験IDの種類数。修正前の失敗を残し、最新試行の failed とは区別する。

終了値1なら入力・証跡の不整合を解消するまで再開しない。2なら保留理由と再試験範囲を責任者に戻す。0は指定した照合処理の完了で、採用・実行・受領の承認には使えない。計画の見直しは旧版を保持し、対象の要約・担当表・草案を再確認する。ID変更で以前の審査を移さない。JSONはUTF-8、数値は安全な整数の十進表記に限る。履歴と要約は各32 MiB、担当表・計画・現況は各4 MiB、宛先別の資料は各256 KiBまで。

独立点検では、依存関係を変更後も旧草案が使えたことと、担当表の一部だけで照合すると兼任を見落とすことが分かった。担当表と依存関係を含めた指紋を各草案に持たせ、未反映の差分作成者、過去の審査記録にある現行のレビュー担当も照合するよう修正した。[公開コマンドからの独立試験](test/independent.test.mjs)で再発を検査する。

## 適用限界

- 正本の信用、担当者の本人性、説明の事実性、資料本文への結論の混入、同一箇所の別ID化、現在の担当や結果の自己申告の真偽は、ハッシュから判定できない。現況の補助項目は申告値を比較する。検査中の変更を再読で確認するが、他プロセスとの排他は保証しない。
- 実製品間の送達、権限・Hookの状態、依存利用、実際の環境差は管理者が照合する。未確認なら操作を行わない。版・案件・担当の不一致は新たな割当を審査する。自動送付、共有版の更新、承認の引き継ぎ、次スプリントの着手は行わない。
- 本記録はA07・A09・A10の補助証跡。v0.16.4の横断台帳903項目に、設問・宛先・反復回数を機械的には加算していない。6環境の実機、Officeの目視、企業管理下での事前阻止、未公開課題の比較と人間による最終受入が残る。

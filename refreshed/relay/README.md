# 担当交代時の照合

[引き継ぎスキル](../skills/ai-se-handover/SKILL.md)を使い、中断時に残した資料と後任が調べた現況を読み取りで比較する。**確認先の変更や担当者の兼任が見つかったら、実行を止めて責任者に判断を戻す。** 変更を上書きしたり、前任者が持っていた権限を後任に移したりしない。

[24役割と宛先](routes.md) ｜ [項目ごとの競合](delta.md) ｜ [試験](../test/relay-independent.test.mjs)

## 架空案件で試す

Node.js 24で統合版の直下から実行する。例に含まれる値は合成データ。旧版の要約や引き継ぎ計画とは別に、この版の[訂正履歴](../examples/story/history.json)で作成した。

```sh
node ai-se.mjs relay --help
node ai-se.mjs relay hash relay/examples/plan.json
node ai-se.mjs relay inspect examples/story examples/story/history.json relay/examples/checkpoint.json f773b784d295d4a9b0927a005d46f2db5832f3a2abe715637540f09cbffb9603 relay/examples/plan.json relay/examples/observed
```

最後のコマンドは終了値2が正しい。[照合結果](examples/report.json)では会員番号の表示処理 DISPLAY は変更が競合し、これに依存する帳票 PRINT も保留となる。用語表 TERMS だけは読取確認に進める。訂正は2回。実帳票 TC-05 と独立レビューは未完了、試験5件の実施者は不明のまま。QA担当から試験実施者を推定しない。

| 終了値 | 担当者の次の行動 |
|---|---|
| 0 | 要求した処理の出力を確認する。送付・業務操作・次スプリントは承認されていない |
| 1 | 入力、証跡、版、規約、担当者の不整合を解消するまで再開しない |
| 2 | `hold` の競合・未確認箇所、`withheld` の設計承認待ち、`attention` の残件を責任者と確認する。独立した `inspect` の項目だけ読取確認できる |

## 前任が準備するもの

1. 許可された案件ディレクトリ DIR の基準ファイル、差分、レビュー、試験原票、適用規約と台帳 HISTORY を保全する。`node ai-se.mjs checkpoint DIR HISTORY CHECKPOINT.json` で要約を新規保存し、出力された指紋を別に保管する。この操作のみファイルを作成する。以降の relay コマンドは標準出力へ返す。
2. [割当例](examples/spec.json)を参考に SPEC を作る。checkpoint に要約のSHA-256、senders に送付元の役割名、actors に送付元と必須の受け手の仮IDを指定する。兼任は同じ仮IDで申告する。sources は要約の sources の順にファイル別の項目IDを各1件割り当てる。各項目で変更担当者・基準ファイルのハッシュ・未適用差分全体のハッシュを突合する。補助資料を含む items は1万件以内。依存関係も明記する。
3. `node ai-se.mjs relay template DIR HISTORY CHECKPOINT.json CHECKPOINT_SHA256 SPEC` の packets が草案の雛形。各キーを専用フォルダー FOLDER でのファイル名とし、該当する値を1ファイルずつ使う。sections は各欄2,048文字以内。個人情報、顧客情報、社外秘、認証情報を含めない。未確認な事項は明記し、独立確認者向けの資料に実装者の合否判断を含めない。
4. `node ai-se.mjs relay record DIR HISTORY CHECKPOINT.json CHECKPOINT_SHA256 SPEC FOLDER` で草案の構造、版、担当と宛先を点検する。人間が内容を確認した計画をFOLDER外の新規ファイル PLAN に保管する。`node ai-se.mjs relay hash PLAN` の指紋を、計画と別の信頼できる経路で後任に引き継ぐ。受領資料だけから再計算した値を照合元にすると、差し替えを検知できない。

## 後任が確認するもの

1. 同じ案件、版、役割、環境、適用規約であることを確認する。製品を切り替える場合はHookの有効性、権限、利用可能な依存も確認する。照合できなければ停止する。
2. template が返す current を基に、独立に調べた現況を [current.json](examples/observed/current.json) として FOLDER に用意する。中断時の値をそのまま転記しない。結果不明は unknown。同じ項目の別案は全件を別々の行に残す。登録済み草案と current.json 以外はこの場所に置かない。
3. `node ai-se.mjs relay inspect DIR HISTORY CHECKPOINT.json PLAN_SHA256 PLAN FOLDER` で比較する。現況で新たに変更した担当者と独立確認者の兼任も検査する。全体の判定 readiness が hold なら、行単位の競合が消えていても残る保留理由を確認する。failedOrFlaggedByVersion は各仕様版で不合格か指摘となった異なる試験IDの数。最新試行の failed とは別に扱う。
4. 計画の変更や版更新時は元の記録を保全し、対象台帳・要約・担当・未反映差分・草案を改めて確認する。旧版の指紋や承認を流用しない。

## 適用範囲

JSON入力はUTF-8、安全な整数の十進表記。履歴・要約は各32 MiB、割当表・計画・現況は各4 MiB、宛先別の草案は各256 KiBまで。検査中に資料を再読するが他プロセスとの排他は保証しない。

識別子の使い分けによる兼任、本人性、草案本文の正確さ、業務上の結論の混入、項目分割の重複や依存の漏れ、現況の申告の正しさは担当者が別途確認する。実製品間の送達、受領、人間の承認を記録したものではない。

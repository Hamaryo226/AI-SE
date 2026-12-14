# 担当交代時の照合

[引き継ぎスキル](../skills/ai-se-handover/SKILL.md)を使い、中断時に残した資料と後任が調べた現況を読み取りで比較する。**確認先の変更や担当者の兼任が見つかったら、実行を止めて責任者に判断を戻す。** 変更を上書きしたり、前任者が持っていた権限を後任に移したりしない。

[24役割と宛先](routes.md) ｜ [項目ごとの競合](delta.md) ｜ [役割別の分担照合](../duties/README.md) ｜ [試験](../test/relay-independent.test.mjs)

## 架空案件で試す

Node.js 24で統合版の直下から実行する。例に含まれる値は合成データ。旧版の要約や引き継ぎ計画とは別に、この版の[訂正履歴](../examples/story/history.json)で作成した。

```sh
node ai-se.mjs relay --help
node ai-se.mjs relay preflight examples/story examples/story/history.json relay/examples/checkpoint.json 9e8b2abc92ce5c2369c7a5cf794f80d78c7c7255c9a6e3a456b25d1242e1f0d6 relay/examples/spec.json relay/examples/observed
node ai-se.mjs relay hash relay/examples/plan.json
node ai-se.mjs relay inspect examples/story examples/story/history.json relay/examples/checkpoint.json c8f53b80fe5235fb1fe1c4e4cdced82ffd5cbfeda7ccef3e16af4f6c081e91f0 relay/examples/plan.json relay/examples/observed
```

preflight では草案3通16欄、比較用の原票1件、再確認2件、指摘0件。終了0でも人間による内容確認を要する。最後の inspect は終了値2が正しい。attention.conflicts は中断時の要約に記録された競合の数。この値が0でも、現況の競合は hold に出る。[照合結果](examples/report.json)では会員番号の表示処理 DISPLAY は変更が競合し、これに依存する帳票 PRINT も保留となる。用語表 TERMS だけは読取確認に進める。訂正は2回。TC-04 は合成試験を通過したが独立再確認が未実施。TC-05 は実帳票未確認、試験5件の実施者は不明のまま。QA担当から試験実施者を推定しない。

| 終了値 | 担当者の次の行動 |
|---|---|
| 0 | 要求した処理の出力を確認する。送付・業務操作・次スプリントは承認されていない |
| 1 | 入力、証跡、版、規約、担当者の不整合を解消するまで再開しない |
| 2 | `hold` の競合・未確認箇所、`withheld` の設計承認待ち、`attention` の残件を責任者と確認する。独立した `inspect` の項目だけ読取確認できる |

## 前任が準備するもの

1. 許可された案件ディレクトリ DIR の基準ファイル、差分、レビュー、試験原票、適用規約と台帳 HISTORY を保全する。`node ai-se.mjs checkpoint DIR HISTORY CHECKPOINT.json` で要約を新規保存し、出力された指紋を別に保管する。この操作のみファイルを作成する。以降の relay コマンドは標準出力へ返す。
2. [割当例](examples/spec.json)を参考に SPEC を作る。checkpoint に要約のSHA-256、senders に送付元の役割名、actors に送付元と必須の受け手の仮IDを指定する。兼任は同じ仮IDで申告する。sources は要約の sources の順にファイル別の項目IDを各1件割り当てる。各項目で変更担当者・基準ファイルのハッシュ・未適用差分全体のハッシュを突合する。補助資料を含む items は1万件以内。依存関係も明記する。
3. `node ai-se.mjs relay template DIR HISTORY CHECKPOINT.json CHECKPOINT_SHA256 SPEC` の packets が草案の雛形。各キーを専用フォルダー FOLDER でのファイル名とし、該当する値を1ファイルずつ使う。sections は各欄2,048文字以内。個人情報、顧客情報、社外秘、認証情報を含めない。未確認な事項は明記し、独立確認者向けの資料に実装者の合否判断を含めない。
4. `node ai-se.mjs relay preflight DIR HISTORY CHECKPOINT.json CHECKPOINT_SHA256 SPEC FOLDER` の findings を空にする。欄の不整合や未確認があれば2、入力構造やファイルの不整合は1。withheld があれば対象の経路は設計承認まで保留。現況の比較は後任の inspect で行う。
5. `node ai-se.mjs relay record DIR HISTORY CHECKPOINT.json CHECKPOINT_SHA256 SPEC FOLDER` で草案の構造、版、担当と宛先を点検する。人間が内容を確認した計画をFOLDER外の新規ファイル PLAN に保管する。`node ai-se.mjs relay hash PLAN` の指紋を、計画と別の信頼できる経路で後任に引き継ぐ。受領資料だけから再計算した値を照合元にすると、差し替えを検知できない。

## 現行の根拠と比較資料を区別する

v0.16.14 以降の引き継ぎは `ai-se/relay/v2`。旧版の要約と計画は旧版で検証して別に保全する。版名の書き換えだけでは移行できない。新しい要約と割当を用意し、template の草案からやり直す。

[QAから人間への草案例](examples/observed/qa--human-acceptance.json)の basis は、履歴と照合した情報を保持する。

| 欄 | 記入と確認 |
|---|---|
| current | 雛形に記録された最新の試験原票名と指紋を変えない。sections.evidence に同じファイル名または指紋と、どの結果を使ったかを書く。最新原票がなければ保留 |
| comparisons | 過去の試験原票を使わなければ空配列。使う場合は1件ごとに file、sha256、reason を指定。旧版名と指紋はこの欄だけに置く。例では tests-4.json の不合格を比較に使い、判定は tests-5.json に基づく |
| independentReview | 独立レビューの記録状態をそのまま引き継ぐ。担当割当で補わない |
| outstanding | 不合格・未実施・独立レビュー指摘のある試験。雛形の順・ID・範囲・結果・指摘有無を維持し、step に個別の再確認手順を記入。試験に通過しても指摘や再確認が残れば対象。recheckRequired がある行は true を維持する |
| sections.unmet と retest | 未達欄に該当IDと現状、再試験欄に再確認範囲を書く。ID、指紋、確認予定だけの記載は避ける |

独立再確認が足りないときは independentReview が recheck-required となる。現行の独立レビュー自体がなければ pending。いずれも前の指摘や不合格について再確認が必要な試験IDを要約の review.unrechecked と草案に保持する。合格したという理由で削除しない。旧仕様の経緯は該当版の decisions に分けて保全する。checkpoint で各版の最後の指摘、不合格、未再確認のIDを次の版にも渡し、独立確認者の rechecked と照合する。現行の試験が合格しても未再確認なら残す。仕様変更で確認条件が変わった場合は、新しい条件での判断を担当者に戻す。単独の story では別の台帳の履歴を照合できないため、複数版の再開には checkpoint と resume を使用する。

未達欄には試験IDを単独または既知IDの一覧で記す。資料パスだけでは代用できない。再確認手順で他の試験に言及するときは対象IDも書く。独立再確認が必要な行と通常の試験待ちの行では、各行の担当と作業の違いを明記する。「TC-04を確認予定」など、IDと仮記入だけで具体的な手順を示さない草案は差し戻す。

事前検査は全草案で記入例の仮記号や既知の旧原票名、対応しないSHA-256を調べる。findings は役割、相手、欄、理由を返し、原文は返さない。指摘を直しても文章の正しさや本人性は未確認。記録時と受領時にも再検査する。proposedPlanHash は出力例の整形を前提とし、実際に保全した計画は別途 hash で確認する。

### 後任役の机上試験

v0.16.14の[2草案](../evidence/receivers/packets.json)と[設問](../evidence/receivers/task.md)だけを読むよう、3人のサブエージェントに別々に依頼した。閲覧範囲は指示で分けた。ファイル番号が小さい原票が現行となる例も含む。6回答とも[事前の正解](../evidence/receivers/key.json)と一致し、再確認手順は[別担当の審査](../evidence/receivers/review.json)で全件合格。独立した製品間の送達、実機の試験、一般的な改善効果は未確認。

`node --test test/relay-*.test.mjs` は草案を再構成し、保存済みの回答と判定を照合する。v0.16.17では旧回答を新しい評価に算入しない。[新しい3草案](../evidence/receivers17/packets.json)に対し、別々の担当3人が[設問](../evidence/receivers17/task.md)だけを追加で読み、全9回答で[正解](../evidence/receivers17/key.json)と一致した。再確認の記述も[別の担当の審査](../evidence/receivers17/review.json)に全件合格した。元の2草案のうち1件では、合成試験を通過したTC-04の再確認が新たに明示される。3件目は全試験が合格し、独立再確認だけが残る。モデルによる回答や採点は再生成しない。

[仕様をまたぐ引き継ぎの回帰](../test/relay-revision.test.mjs)では、実帳票の条件だけが変わった第4仕様版を作り、TC-04の再確認を未実施、記載漏れ、記録済みに分けて検証する。

## 後任が確認するもの

1. 同じ案件、版、役割、環境、適用規約であることを確認する。製品を切り替える場合はHookの有効性、権限、利用可能な依存も確認する。照合できなければ停止する。
2. template が返す current を基に、独立に調べた現況を [current.json](examples/observed/current.json) として FOLDER に用意する。中断時の値をそのまま転記しない。結果不明は unknown。同じ項目の別案は全件を別々の行に残す。登録済み草案と current.json 以外はこの場所に置かない。
3. `node ai-se.mjs relay inspect DIR HISTORY CHECKPOINT.json PLAN_SHA256 PLAN FOLDER` で比較する。現況で新たに変更した担当者と独立確認者の兼任も検査する。全体の判定 readiness が hold なら、行単位の競合が消えていても残る保留理由を確認する。failedOrFlaggedByVersion は各仕様版で不合格か指摘となった異なる試験IDの数。最新試行の failed とは別に扱う。
4. 計画の変更や版更新時は元の記録を保全し、対象台帳・要約・担当・未反映差分・草案を改めて確認する。旧版の指紋や承認を流用しない。

## 適用範囲

JSON入力はUTF-8、安全な整数の十進表記。履歴・要約は各32 MiB、割当表・計画・現況は各4 MiB、宛先別の草案は各256 KiBまで。検査中に資料を再読するが他プロセスとの排他は保証しない。

識別子の使い分けによる兼任、本人性、草案本文の正確さ、業務上の結論の混入、項目分割の重複や依存の漏れ、現況の申告の正しさは担当者が別途確認する。実製品間の送達、受領、人間の承認を記録したものではない。

## v0.16.35の再生成と旧回答の保全

`node --test test/relay-review.test.mjs test/relay-receivers.test.mjs` で以下を確認できる。

1. [架空案件の再生成試験](../test/relay-review.test.mjs)は一時領域に `checkpoint` で要約を新規作成し、そのSHA-256を割当表に設定する。`template` が返した宛先別の3通に、合成例の各欄、比較用原票と理由、試験IDに対応する再確認手順を記入する。現行原票・指摘・再確認の要否は履歴から復元する。
2. `preflight` の指摘が空で、提案された指紋が `record` で出力した計画のSHA-256と一致することを確かめる。雛形の現況に合成例の競合を含む4行を設定し、`inspect` の結果を同梱例と照合する。v0.16.25とv0.16.29の計画の指紋や、旧版の版名・割当表の指紋を含む草案は拒否される。
3. [後任役の試験](../test/relay-receivers.test.mjs)では、QAから人間への3事例を [再構成](../tools/relay-cases.mjs) し、v0.16.17の各事例と比べて `context.release` と `context.specHash` だけが変わったことを検査する。v0.16.14の6回答とv0.16.17の9回答は、各版の設問・草案・正解・回答・審査のファイル一式と指紋を固定し、当時の正解と審査に照らして確認する。v0.16.35で新たな後任への出題や回答の収集は行っていない。

preflight の outstanding は履歴上の未完・再確認試験の件数。QAが送付元にいない場合や草案の記入漏れがある場合も、履歴にある残件を数える。

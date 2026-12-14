# AI-SE v0.16.35　統合検証版

2026年12月14日 ｜ 国内法人向けシステム開発・Scrum・Lv.3 ｜ **正式受入・共有配布は保留**

15本の[スキル](skills/)、24種の[役割](roles/)、3製品のHook、導入・診断・復旧、スキル作成と評価、会員管理の検証例を1つのZIPにまとめた。Node.js 24の標準機能を使用。検証用の一時領域と架空データで試す。人間の承認、組織の設定変更、顧客提出、外部送信、追加導入は行っていない。

[要件](docs/requirements.md) ｜ [受入条件](docs/acceptance.md) ｜ [ローカル回帰の記録](evidence/local.json) ｜ [スキル作成手順](skills/ai-se-skill-factory/SKILL.md)

## 今回の変更

- [分担照合](duties/README.md)を `node ai-se.mjs duties` に統合。24役割の操作と変更対象を確認し、変更者と独立確認者が同じなら保留する。引き継ぎの残件数は、草案に記載がない場合も検証した履歴から計算する。
- [案件切替](docs/project-isolation.md)で案件・チーム・スプリントを切り替え、以前の署名や規約の取り違えを調べる。`node tools/scope-evidence.mjs` は送信・導入・署名の合成試験も再実行し、[11項目の根拠](evidence/scope-evidence.json)と照合する。実際の送信や導入は行わない。
- v0.16.29からは配置先50ファイルを維持し、検証用のCLI、試験と記録を更新。旧版の資料は保全し、版に結び付く要約・草案・計画・試験票を現行版で作り直す。

## v0.16.29での変更

[作成手順 v0.16.27](skills/ai-se-skill-factory/SKILL.md)で、選抜した行と表示順を原表に戻って別々に確かめるようにした。v0.16.25 からの更新で配置先の内容が変わるのはこの本文のみ。既存の署名、試験票、引き継ぎ計画は対象版を確かめて保全し、別の版に流用しない。

[交換受付と共同実演枠での検証](docs/priority.md)では、交換受付の回帰課題が25/32から32/32に改善。別の業務である展示会の割当は両群とも3回全て正答した。過去の重大不合格と再試験を分け、全15本の新版審査、実環境での動作、人間の最終判断を残している。

## v0.16.25での変更

[移行スキル](skills/ai-se-migration/SKILL.md)の照合報告で、金額の一致と移行全体の判断を分ける。本番適用の依頼には移行責任者宛ての報告案を返し、復旧結果の未提出、試験未実施、合格を区別する。[岸壁使用料などの試験と適用範囲](docs/quay.md)を参照。

スキルの改訂時は[旧版と未採用案の版表示](docs/scoring.md)の再利用も検出する。v0.16.19からの配置物の変更は移行スキルの本文だけ。旧版の引き継ぎ計画、試験票は保全し、今回の版で作り直す。

## v0.16.19での変更

[影響調査](skills/ai-se-impact/SKILL.md)で、契約上維持する識別子、規程の適用時点、同じ影響区分に至る資料間の矛盾を確認する。区分とは別に判断保留と解除条件を記録する。[物流案件の追試と制限](docs/inquiry.md)を参照。

## v0.16.17での変更

**v0.16.15以前の署名、申請、引き継ぎ計画は再作成が必要。** [規約改訂時の移行手順](docs/policy-transition.md)で先に保存対象と再承認の範囲を確認する。

- 規約の4階層を区別する。顧客側ですでに制限している組織規約の変更も検出し、一覧の並べ替え・重複とは分ける。旧版との[4,096通りの比較](evidence/policy-compat.json)で実効値と競合の一致を確認した。
- 受入の草案で、直近の試験に合格しても前回の指摘の独立再確認が残っていれば試験IDと再確認手順を引き継ぐ。[後任役による追試](evidence/receivers17/task.md)は3草案×3人。テスト合格と指摘の解消を区別した。

## 前版までの点検

[6環境の入力検査](docs/field-coverage.md)と[Officeの目視記録](docs/office-field.md)を修正した。不可視文字だけの観測や、空白・全角半角の差だけで複製した本文は集計を停止する。原本の照合には従来通り元のバイト列を使う。実測と人間の受入は未実施。

v0.16.14のCLIで追加した点検も収録した。導入先のスキル・役割・Hookへ自動追加されるコマンドはない。検証用ZIPの直下から実行する。

- [担当交代](relay/README.md)では `relay preflight` で古い根拠や未記入を点検する。QAの未達を試験ごとに整理し、比較専用の資料と現行の根拠を分ける。引き継ぎ書式はv2を使う。
- [スキル作成の実測票](docs/resources.md)では `resources` で同条件3試行の入力・出力、所要時間、実費を集計する。欠測しても判明した超過は保持する。
- [Excelの更新結果](docs/sample-review.md)では `office-sample` で両OSが同じ誤りを含む場合も検出する。対象は同梱のxlsx例。
- [JSONの完全置換](docs/json-preview.md)では `json-preview` で原本と変更案を点検する。任意の読取検査で、製品上の直接編集を強制的に止める設定は含まない。

[統合内容・旧形式からの移行](docs/integration.md) ｜ [更新と復帰](docs/upgrade.md) ｜ [担当交代](relay/README.md)

| 項目 | この版の確認結果 | 残る確認 |
|---|---|---|
| 配布と復旧 | 7構成で[3方式・28か所](evidence/deploy.json)の試験。[v0.15.0](evidence/upgrade.json)・[v0.16.5](evidence/upgrade-165.json)・[v0.16.9](evidence/upgrade-169.json)・[v0.16.11](evidence/upgrade-1611.json)・[v0.16.14](evidence/upgrade-1614.json)・[v0.16.15](evidence/upgrade-1615.json)・[v0.16.17](evidence/upgrade-1617.json)・[v0.16.19](evidence/upgrade-1619.json)・[v0.16.25](evidence/upgrade-1625.json)・[v0.16.29](evidence/upgrade-1629.json)から更新・復帰・解除。ロック中は変更なしの再適用も停止 | 製品での発見と権限、実端末での復旧 |
| スキル | 15本の[審査時ハッシュ](test/bundles.json)と各製品の配置先を照合。移行の報告手順を改訂 | 非公開課題の比較、費用・時間、実製品での発動 |
| 改善と評価 | 本文と参照手順を別々に修正し、同梱版を固定。[対応比較](docs/pairs.md)と[影響調査の採点](docs/impact-score.md)を追加 | 実施記録の本人性と旧版の再評価 |
| 引き継ぎ | [履歴と現況の照合](relay/README.md)で、重複する修正案、審査担当の兼任、未解消の依存先を検出 | 実製品間の引き継ぎ12経路 |
| ROLE-004 | [支店と法人を区別する追試](evidence/analyst.md)と[所属照合](affiliation.md)を追加。部分台帳81通りを総当たりと照合 | 未使用課題での独立審査 |
| DOC-pair-original / plan | [Excel原本と更新計画](docs/office-field.md)をWindowsとmacOSの間で照合。不一致なら両方のExcelを不合格にし、片側欠測なら照合を保留 | [実Office 0/24点](evidence/office.json)、目視と本人性の確認 |
| SEC-053 / SEC-056 | [設定検出の模擬試験](test/codex-readiness.test.mjs)と[Hookの合成試験](docs/hook-coverage.md)。未信頼、欠測、版違い、配布ロックを区別 | 未信頼で許可外の操作が通った旧版の実測は未解決。事後警告だけでは実行前の阻止を保証できない |

v0.16.4の横断台帳は旧版、審査案、過去の実測を含む。上記の追試で903項目の合否を上書きしていない。通常配布版v0.15.0やその全履歴と分け、ここには現在の機能と関連する試験を収録した。合成試験の件数を実機試験や品質基準の項目数に加算しない。

## まず試す

検証ZIPを新規フォルダーに展開し、その直下で実行する。作業ツリーでは harbor フォルダーが起点。下記の操作は実製品を起動しない。

```sh
node ai-se.mjs --help
node ai-se.mjs inspect-skill skills/ai-se-skill-factory
node ai-se.mjs trace . evidence/lab-trace.json
node ai-se.mjs affiliation examples/affiliation.json
```

最後の例は移管前の資料しかない支店を含む。表示3人、資料との差の候補は2人または6人。想定どおり保留し、終了値2を返す。[候補生成から試験割当までの手順](skills/ai-se-skill-factory/references/commands.md)では、承認済みの独立した審査先を使う。付属の例と架空観測は調整用。

## 再現と版の確認

```sh
node tools/verify.mjs --check
node tools/deploy.mjs
node tools/field-coverage.mjs
node tools/office-field.mjs
node tools/pack.mjs copy.zip
```

verify の --check は同梱資料のSHA-256を照合し、全試験を3回実行して試験名、合格数、11題のモデル追跡を保存記録と比較する。実行環境の違いは別に表示する。pack も検証を再実行し、一致した対象だけを新規ファイルに書く。ZIPは未署名。取得元と外部で管理したSHA-256を確認する。

旧版からの復帰試験には別途保存した旧版のZIPが必要。[再現手順](docs/upgrade.md)に従い、専用の一時領域で実行する。外部からの同時書き換えや強制終了後の自動復旧は保証しない。

## 配置・停止・復帰

- 検証用の空の案件ディレクトリを DIR とする。まず `node ai-se.mjs install DIR --products=codex,claude,copilot` で変更案を確認する。単独または組合せを選べる。CopilotはVS Codeのみを対象にし、併設時は他製品のスキル配置を共用する。重複検出の有無は各製品で確認する。
- `node ai-se.mjs doctor DIR` は配置記録とファイルを照合する。整合性の異常は終了1。配布ロックが残っている場合は作業を停止し、管理者が実行状況と控えを確認する。ロックを独断で削除しない。
- `doctor DIR --codex` は条件が整っている場合に実製品の一覧を問い合わせるため許可済みの環境に限る。設定一致でも実行前阻止は未検証のまま終了2。実機の許可・禁止の両経路を別途実測する。
- 更新前に設定と復旧用記録を保全する。変更案は `node ai-se.mjs update DIR`、直前の配置への復帰案は `node ai-se.mjs rollback DIR`、解除案は `node ai-se.mjs uninstall DIR`。適用には各コマンド末尾の `--apply` と該当操作の権限が必要。利用者の変更が見つかった場合は両方を保持し、差分と復帰範囲を確認する。

## v1.0.0への残件

[6環境の実機記録](evidence/field.json)は0/66件。Windows・macOSそれぞれのClaude Code CLI、Codex CLI、VS Code内GitHub Copilotで[操作](docs/verification.md)と[証跡](docs/field-coverage.md)を揃える。自然発動の本試験は0/54,000回。実構成の移行・復旧、未観測の条件を明示する業務分析の再審査、非公開の同条件比較、重大影響と全影響の再現率、未承認例外の解消も必要。担当者は対象版・承認範囲・残存リスク・氏名・日時を確認して最終受入を別途記録する。

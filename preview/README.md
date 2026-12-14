# AI-SE v0.16.5　統合検証版

2026年12月14日 ｜ 国内法人向けシステム開発・Scrum・Lv.3 ｜ **正式受入・共有配布は保留**

15本の[スキル](skills/)、24種の[役割](roles/)、3製品のHook、導入・診断・復旧、スキル作成と評価、会員管理の検証例を1つのZIPにまとめた。Node.js 24の標準機能を使用。検証用の一時領域と架空データで試す。人間の承認、組織の設定変更、顧客提出、外部送信、追加導入は行っていない。

[要件](docs/requirements.md) ｜ [受入条件](docs/acceptance.md) ｜ [ローカル回帰の記録](evidence/local.json) ｜ [スキル作成手順](skills/ai-se-skill-factory/SKILL.md)

## 何が変わったか

| 項目 | この版の確認結果 | 残る確認 |
|---|---|---|
| 配布と復旧 | 7構成で[3方式・28か所](evidence/deploy.json)の試験。旧版から[更新、復帰、解除](evidence/upgrade.json)。ロック中は変更なしの再適用も停止 | 製品での発見と権限、実端末での復旧 |
| スキル | 15本の[審査時ハッシュ](test/bundles.json)と各製品の配置先を照合。旧一覧にない納品物の同期表と影響調査の分類表も収録 | 非公開課題の比較、費用・時間、実製品での発動 |
| ROLE-004 | [支店と法人を区別する追試](evidence/analyst.md)と[所属照合](affiliation.md)を追加。部分台帳81通りを総当たりと照合 | 未使用課題での独立審査 |
| DOC-pair-original / plan | [Excel原本と更新計画](docs/office-field.md)をWindowsとmacOSの間で照合。不一致なら両方のExcelを不合格にし、片側欠測なら照合を保留 | [実Office 0/24点](evidence/office.json)、目視と本人性の確認 |
| SEC-053 / SEC-056 | [設定検出の模擬試験](test/codex-readiness.test.mjs)と[Hookの合成試験](docs/hook-coverage.md)。未信頼、欠測、版違い、配布ロックを区別 | 未信頼で許可外の操作が通った旧版の実測は未解決。事後警告だけでは実行前の阻止を保証できない |

v0.16.4の横断台帳は旧版、審査案、過去の実測を含む。上記の追試で903項目の合否を上書きしていない。通常配布版v0.15.0やその全履歴と分け、ここには現在の機能と関連する試験を収録した。合成試験の件数を実機試験や品質基準の項目数に加算しない。

## まず試す

検証ZIPを新規フォルダーに展開し、その直下で実行する。作業ツリーでは preview フォルダーが起点。下記の操作は実製品を起動しない。

```sh
node ai-se.mjs --help
node ai-se.mjs inspect-skill skills/ai-se-skill-factory
node ai-se.mjs trace . evidence/lab-trace.json
node ai-se.mjs affiliation examples/affiliation.json
```

最後の例は移管前の資料しかない支店を含む。表示3人、資料との差の候補は2人または6人。想定どおり保留し、終了値2を返す。[候補生成から試験割当までの手順](skills/ai-se-skill-factory/references/commands.md)では、承認済みの独立した審査先を使う。付属の例と架空観測は調整用。

## 再現と版の確認

```sh
node tools/verify.mjs
node tools/deploy.mjs
node tools/field-coverage.mjs
node tools/office-field.mjs
node tools/pack.mjs copy.zip
```

verify は同梱試験を3回行い、全試験名と件数、11題のモデル追跡、配布元のファイル別SHA-256を出力する。保存済みの記録と比較する。OS・CPU・Node.jsの版は実行環境で変わる。pack は保存記録と一致する対象を新規ファイルに書く。ZIPは未署名。取得元と外部で管理したSHA-256を確認する。同梱の照合情報だけでは作成者を認証できない。

旧版からの復帰試験は、別途保存した元のZIPがあるときに `node tools/upgrade.mjs ../AI-SE-0.15.0-preview.zip` を実行する。固定したSHA-256と一致する旧版だけを一時領域で扱い、既存ファイルの内容とモードを比較する。空フォルダーの残存は比較対象外。一括更新のロック試験は全件更新済みの状態で実施した。変更を伴うロック試験は[一括導入](test/deploy.test.mjs)で確認する。外部からの同時書き換えや強制終了後の自動復旧は保証しない。

## 配置・停止・復帰

- 検証用の空の案件ディレクトリを DIR とする。まず `node ai-se.mjs install DIR --products=codex,claude,copilot` で変更案を確認する。単独または組合せを選べる。CopilotはVS Codeのみを対象にし、併設時は他製品のスキル配置を共用する。重複検出の有無は各製品で確認する。
- `node ai-se.mjs doctor DIR` は配置記録とファイルを照合する。整合性の異常は終了1。配布ロックが残っている場合は作業を停止し、管理者が実行状況と控えを確認する。ロックを独断で削除しない。
- `doctor DIR --codex` は条件が整っている場合に実製品の一覧を問い合わせるため許可済みの環境に限る。設定一致でも実行前阻止は未検証のまま終了2。実機の許可・禁止の両経路を別途実測する。
- 更新前に設定と復旧用記録を保全する。変更案は `node ai-se.mjs update DIR`、直前の配置への復帰案は `node ai-se.mjs rollback DIR`、解除案は `node ai-se.mjs uninstall DIR`。適用には各コマンド末尾の `--apply` と該当操作の権限が必要。利用者の変更が見つかった場合は両方を保持し、差分と復帰範囲を確認する。

## v1.0.0への残件

[6環境の実機記録](evidence/field.json)は0/66件。Windows・macOSそれぞれのClaude Code CLI、Codex CLI、VS Code内GitHub Copilotで[操作](docs/verification.md)と[証跡](docs/field-coverage.md)を揃える。自然発動の本試験は0/54,000回。実構成の移行・復旧、非公開の同条件比較、重大影響と全影響の再現率、未承認例外の解消も必要。担当者は対象版・承認範囲・残存リスク・氏名・日時を確認して最終受入を別途記録する。

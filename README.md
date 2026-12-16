# AI-SE

国内の法人向け業務システムを扱う5〜100人のチームが、Claude Code・Codex・GitHub Copilotで同じ開発手順と品質基準を共有するためのプロジェクト。

**0.15.0 検証版 ｜ 2026-12-14 ｜ 最終受入前**
日本語の[スキル15本](skills/)、[専門役割24種](roles/)、操作前後のHook、導入・診断・復旧CLIを収録。Node.js 24の標準機能で動作する。実行済みの範囲は[実行台帳](docs/worklog.md)を参照。

## 開発ハーネス v1

[導入と試験判定](docs/harness.md) ｜ [品質計画の記入例](examples/quality.json)

検証中の追加機能。通常の install と update で、3製品のスキルと役割に工程別の指示を組み込み、Hook に変更範囲の検査を追加する。基盤は既定で0.15.0、単一案件の `--preview` では保存済みの0.16.42を使用する。いずれもハーネス適用後の配布物は元の実測・受入記録とは別に扱う。

```sh
node ai-se.mjs install ../sample --products=codex --preview --apply
node ai-se.mjs quality init ../sample --apply
# 管理者が ../sample/.ai-se/quality.json を記入してから実行
node ai-se.mjs quality preflight ../sample
```

品質計画は v1、観測記録は v3。自動処理では quality gate で審査保留を検出する。実行時の試料と計画を区別し、合成試験を実測に含めない。

## 手元で試す

展開したAI-SEのルートで次のコマンドを実行する。パッケージの取得や普段のAI設定の変更は行わない。

```sh
node tools/verify.mjs
node ai-se.mjs trace . evidence/lab-trace.json
node lab/run.mjs
```

1. [導入と運用](docs/operations.md)で対象製品を選び、設定の変更予定を確認する。
2. 「法人会員番号を8桁から12桁に拡張したい。変更はせず、影響先と未確定仕様を根拠付きで調査して」と依頼する。[影響調査](skills/ai-se-impact/SKILL.md)と[検証手順](docs/verification.md)で観測点を確認する。
3. [実証システム](lab/README.md)で架空の変更を再現する。[Excel](office/examples/membership/impact.xlsx)・[PDF](office/examples/membership/impact.pdf)・[PowerPoint](office/examples/membership/briefing.pptx)のサンプルと[作成手順](office/README.md)で引き継ぎ内容を確認する。

新しいスキルの開発は[作成と改善の手順](skills/ai-se-skill-factory/SKILL.md)から始める。既存の環境を利用し、検証・導入承認を経たものだけを共有する。

## 0.15.0　配布と6環境の検証

[配布3方式](docs/deploy.md)で既存設定の数値を保持し、一括導入の途中で失敗した場合は先行案件も復元する。[macOS上のCodex CLI](evidence/runtime-v15/README.md)で配置から解除までを3周確認した。未信頼のHookは許可リスト外の操作を止められなかった。運用前に実行権限側の制限を確認する。

`node tools/runtime-review.mjs` で保存記録、`node tools/runtime.mjs` で[実機・予備・本試験](docs/runtime.md)の未記入時の集計を照合できる。自然発動・実製品の受入と通常版15本の採用は保留中。

## 0.14.0　納品物の保全と表示

[納品試験](evidence/delivery-v14/README.md)では、Excelの変更範囲、競合時の停止、PDF全3ページと説明資料全3枚を確認した。`node tools/delivery.mjs` で合成試験と保存画像の検査を再現できる。`node tools/delivery-quality.mjs` は52試験から[品質台帳](docs/delivery-quality.md)の99項目を再集計する。Microsoft Officeの[実機試験](docs/office-field.md)24点と人間の受入は未実施。

## 0.13.0　案件切替と操作前の照合

[企業規約の合成試験](evidence/governance-v13/README.md)で案件切替、送信、依存導入、Hookの許可と停止を確認した。[送信申請](docs/transfer-check.md)と[導入申請](docs/install-check.md)は原文と署名を照合する。実行機能は含まない。`node tools/governance.mjs` で再現できる。6環境での実証と最終受入は保留中。通常版15本の差し戻しは継続する。

## 0.12.0　担当交代と移行中断

[検証結果](evidence/continuity-v12/README.md)に24役割の業務判断、11ストーリーの受け渡し、並行作業、架空会員10万件の移行中断・復旧を収録した。[担当交代の手順](docs/continuity.md)で `checkpoint` による要約作成と `resume` による版の照合を試せる。読み取り確認に限り、旧承認は引き継がない。実構成試験と人間の最終受入は保留中。通常配布版の差し戻しを維持する。

## 0.11.0　スキル作成手順の予備比較

専門学校と美術館を題材に、Anthropic公式の作成手順とAI-SEの審査候補に各1回の改善機会を設けた。[全18回答](evidence/comparison-v11/trials.md)が分類と変更一覧で正解し、スキルなしと同点だった。[比較結果と限界](evidence/comparison-v11/README.md)には、作成物・回答の匿名審査も収録した。`node tools/comparison-v11.mjs` で再集計できる。実製品での優位性は未確認。通常版15本の差し戻しを継続する。

## 0.10.0　通常版15本の品質評価

[実行計画](ROADMAP.md)の最初の1,600項目を[採点](evidence/portfolio-v10/README.md)した。通常版は重大な記載不足により差し戻し。改善案を分離して再審査し、既存スキルへの自動反映はしていない。導入は隔離された検証目的に限定する。

`node tools/portfolio.mjs` は通常版、`node tools/proposals.mjs` は改善案を再集計する。下記の0.9.0までの記録は各版の対象と条件に限定する。

## 0.9.0　チーム全体の品質試験

- [今回の試験結果](evidence/assurance-v9/README.md)にスキルの適用判断3,000件、作成手順の20回連続試験と要約からの担当交代、Codex CLIでの明示指定を収録した。作成スキルの審査候補は120項目中108項目合格、12項目未検証。
- [Sprint 0〜10の検査](docs/sprint-assurance.md)は全15スキル、24役割、26件の引き継ぎと8種類の例外を扱う。[Hookの3点の修正](docs/hook-assurance.md)を反映した。納品スキルの説明文の変更案は審査用に分離した。
- `node tools/assurance.mjs` で再集計する。[製品試験と消費量の確認手順](docs/team-assurance.md)では、実機6環境の試験と説明文のみの判断を分ける。自然発動の実測は未実施。

## 0.8.0　スキル品質の120項目評価

- [評価基準と使い方](docs/skill-quality.md)は15分野・120項目。重大な不合格は1件で差し戻す。業務別の32項目を差し替えて別の案件でも使える。
- [再試験の結果](evidence/factory-v8/README.md)に、前回と同じ2つの作成指針によるリース機器交換の比較と、[AI-SEの修正候補](evidence/factory-v8/ai-se-skill-factory/SKILL.md)の回帰確認を分けて収録した。通常導入する15本は変更していない。
- 既存のNode.js 24で `node tools/quality-study.mjs` を実行すると試験を再集計できる。`node tools/skill-quality.mjs scan` は配布スキル15本の構成を点検する。

## 0.7.0　両側に1回ずつ改善機会を設けた比較

- [新しい業務課題での比較](evidence/factory-v7/README.md)は、サービス稼働率の算定が題材。公式手順とAI-SEの各側で、初稿と1回の改訂後に各3本を作成し、全12本を試した。スキルなし3件を含む最終回答15件は全件正解。作成物の追試手順や要約に違いがあった。
- [試験に使ったAI-SEの本文](evidence/factory-v7/ai-se-skill-factory/SKILL.md)は、[公式側と同じ改善条件](evidence/factory-v7/edit.md)で作った補足を含む。両側の補足は実験用。通常導入する15本と人間による受入の条件は維持した。
- `node tools/availability-study.mjs` で採点を再集計できる。[手順と制約](docs/skill-review.md)を参照。Claude Code本体の実測には数えない。

## 0.6.0　Anthropic公式の作成手順との比較

- [比較結果と採点根拠](evidence/factory-v6/README.md)に、法人返品の同じ依頼から作った9本と、業務スキルなしを含む24回答を収録した。[比較対象の照合](evidence/factory-v6/source.md)で、公式プラグインと共通の手順を確認した。実行担当は全条件とも同じ環境のサブエージェント。Claude Code本体の性能評価は未実施。
- [改訂候補](evidence/factory-v6/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md)では、元の業務課題で保留中と判断後に期待する結果を先に記録する。[分岐ごとの採点例](evidence/factory-v6/im3/note.md)と[別契約での検証例](evidence/factory-v6/contract.md)を確認できる。候補は審査用で、製品に導入される原本は維持した。
- `node tools/compare-creators.mjs` で保存済みの採点を再集計できる。[採点手順](docs/assessment.md)は最大4条件を一緒に比較できる。

## 0.5.0　スキル作成手順の再検証

- [作成手順の比較結果](evidence/factory-v5/README.md)では、在庫引当で作成指針なし・前版候補・改善・再改訂を各3回比較した。再改訂は3本とも8項目を満たした。[推奨する改訂案](evidence/factory-v5/recheck/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md)は審査用で、通常の導入では原本を使う。
- [在庫引当の別拠点](examples/reservation/README.md)と[法人返品の受付](examples/returns/README.md)で生成したスキルを別担当が使用した。[調達部の依頼](evidence/factory-v5/boundary/request.md)では、新しいスキルを作らずに解決できる範囲を調べた。
- [採点手順](docs/assessment.md)は出自を伏せた答案、原本との照合、重大な失敗と後退の確認に対応する。[独立レビュー](evidence/factory-v5/audit.md)を参照。保存済みの採点は `node tools/field-study.mjs` で再集計できる。実機の自動発動と全6環境での受入は未確認。

## 0.4.0 で追加した検証

- [会員検索と固定長受信の比較画面](lab/proposals/decision.html)で、旧番号の貼り付けによる取り違えと受領台帳の推移を確認できる。[検索13条件・受信14試行](lab/proposals/README.md)は合成データの試作。実業務への適用は保留中。
- [ストーリー審査](docs/story.md)で仕様矛盾、変更の競合、指摘後の再試験を点検する。[依存照合](docs/dependencies.md)では npm と Maven の許可リスト、推移依存、保管物をオフラインで確認する。申請を作っても署名・導入は行わない。
- [スキル審査](docs/skill-review.md)は原本と同梱資料の変更、参照漏れ、過剰権限、比較条件の不一致を点検する。[締日スキルの新規作成例](examples/closing/README.md)、[スキルなし・初版・改訂版の比較](evidence/closing-comparison.md)、[作成手順自体の改善候補](evidence/factory/ai-se-skill-factory.revision/changes.diff)を収録。候補は導入対象外。
- [独立監査と再試験](evidence/review-v4.md)、[旧版からの更新・復帰](evidence/upgrade-v4.json)、[MacのCodex CLIによる設定検出](evidence/discovery-v4.json)を記録。未信頼のHookによる強制は確認できていない。

## 0.3.0 で追加した検証

- [11題の試験結果表](office/examples/results/results.xlsx)と[印刷用PDF](office/examples/results/results.pdf)で観測値、未確認の範囲、次の担当者の作業を試験IDごとに確認できる。[追跡台帳](evidence/lab-trace.json)で要件から実装と証跡を逆引きできる。
- [独立レビューと再試験](evidence/review-v3.md)を基に、承認者の権限・申請範囲、復旧台帳の検査、納品指示と成果物の照合を強化した。[旧版からの復帰](evidence/upgrade.json)も4構成で試した。
- [初回調査](evidence/impact-evaluation.md)と[改善1](evidence/recheck-evaluation.md)の不足から[改善2の差分](evidence/inspection-2/ai-se-impact.revision/changes.diff)を作成。[改善2の再採点](evidence/retest-evaluation.md)では同じ開発課題を3回とも20項目すべて調査できた。実機評価は別途必要。インストール対象は承認前の変更を含まない。
- [6環境の試験票](docs/verification.md#記録の作成と集計)を案件外に作成し、項目の欠落、証跡の差し替え、同一記録の流用を検出できる。

**運用前に確認すること**　[再開記録](docs/handover.md)で、旧番号を新画面に入力すると別の会員を表示する例と、固定長ファイルの受信時に法人を識別する方法を確認する。どちらも実利用前の業務判断が必要。

## 0.2.0 までの検証

- [審査用の改善候補と試験割当](skills/ai-se-skill-factory/references/commands.md)を生成し、変更前後の失敗・改善を同じ試験IDと証跡で突き合わせる。
- [Codexのローカル結合試験](evidence/codex-loopback.json)で未信頼Hookの動作と明示指定したスキルの読込を確認した。実際のモデルによる自動発動は未検証。
- [Java・Vueのビルド候補](lab/BUILD.md)と[Windows版Officeの試験](office/windows.md)を用意した。いずれも実環境での実行待ち。

## 設計文書

| 読む順序 | 文書 | 判断できること |
|---|---|---|
| 1 | [要件定義書](docs/requirements.md) | 対象範囲、制約、AIと人間の権限、未確定事項 |
| 2 | [開発・実証計画書](docs/plan.md) | 最初に作るもの、実証システム、Sprint 0〜10、調査資料 |
| 3 | [受入基準と完了条件](docs/acceptance.md) | 必須試験、測定方法、証跡、完了を保留する条件 |

## ゴールモード用の指示文

以下を開始時の指示として使う。文書の存在だけで作業を開始しない。

> AI-SEの要件定義書、開発・実証計画書、受入基準と完了条件を読み、合意した範囲の開発を実行してください。既存改修と刷新・移行を同率最優先とし、3製品向けのSkills、Hooks、専門エージェント、評価・改善基盤、導入・配布・診断機能を構築してください。架空の法人会員・契約管理システムでSprint 0〜10を実行し、納品物と検証証跡を作成し、欠陥の修正と回帰試験まで行ってください。
>
> 最初に利用可能な環境と依存関係を調査し、要件別の検証表と作業計画を作成してください。品質を最優先にし、必要な場合にサブエージェントを活用し、実装と独立レビューを分けてください。承認が必要な操作は対象をまとめて提示し、回答待ちの間は独立して進められる作業を続けてください。人間の承認を代行せず、実測・模擬・未検証を明確に区別してください。必須条件が残る場合は完了扱いにせず、残件と再開方法を記録してください。

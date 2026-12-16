# AI-SE

国内の法人向け業務システムを扱う5〜100人のチームが、Claude Code・Codex・GitHub Copilotで同じ開発手順と品質基準を共有するためのプロジェクト。

**開発ハーネス v1 ｜ 計画 v1・観測 v3 ｜ 正式受入前**
日本語の[スキル15本](skills/)、[専門役割24種](roles/)、操作前後のHook、導入・診断・復旧CLIを収録。Node.js 24の標準機能で動作する。実行済みの範囲は[実行台帳](docs/worklog.md)を参照。

## スキル・エージェントを単体で使う

別の案件で使うものだけを選べる。次の例では既存の案件に影響調査スキルとレビュー担当を置く。まず `--apply` を外して配置予定を確認できる。

```sh
node ai-se.mjs standalone ../sample --product=codex --skills=ai-se-impact --agents=ai-se-reviewer --apply
node ai-se.mjs standalone AI-SE-standalone.zip --apply
```

2行目は持ち出し用の全件ZIPを新規作成する独立したコマンド。展開後は [単体版の使い方](docs/standalone.md) に従い、スキル1フォルダーまたは製品別の役割1ファイルから使える。AI-SE本体、品質計画、Hookの導入は不要。既存の管理案件には次の手順を使う。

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

## 版と記録の探し方

- [実行計画・残件・旧版の復元方法](ROADMAP.md) に進捗と判断待ちをまとめた。過去の試験結果は [実行台帳](docs/worklog.md) と [版別の変更履歴](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/README.md) を参照する。
- 通常の基盤は 0.15.0。preview が参照する [固定版 0.16.42](releases/AI-SE-0.16.42-preview.zip) は変更せずに格納している。リポジトリの releases/legacy/ は旧版からの更新試験専用で、配布には含めない。
- [検証手順](docs/verification.md) に沿って新しい ZIP を作る。生成物は配布元に混ぜず、試験結果は対象版ごとに保管する。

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

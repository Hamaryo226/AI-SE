# 進捗記録（progress.md）

## 工程一覧

| # | 工程 | 状態 | 備考 |
|---|---|---|---|
| 00 | 基準・環境固定 | 完了 | HEAD=871f478、Node.js不在を記録 |
| 00b | 評価基準の事前固定（00-plan.md） | 完了 | 結果未参照で作成 |
| 01 | アーキテクチャ静的調査 | 完了 | payload 50/50 SHA一致を実測 |
| 02 | 全15スキル個別審査 | 完了 | 20観点マトリクス、13確認/7未検証 |
| 03 | Skill Factory重点監査 | 完了 | diff 3箇所、汎用性・非盲検性を指摘 |
| 04 | 会員管理システム原票検算 | 完了 | 15,604円・905円・18B・T30 2件一致 |
| 05 | first-pass.md 保存 | 完了 | 台帳未参照で保存済み |
| 06 | 第二次評価・証跡照合 | 完了 | 台帳再集計 908行/887合格/1不合格/20未検証、STATUS・ruling・work照合 |
| 07 | 再集計・指摘台帳・採点 | 完了 | 指摘25件（P0=0, P1=8, P2=15, P3=2）、54.1/82.2 |
| 08 | 報告書 01〜13 作成 | 完了 | 13ファイル作成済み |

## 参照制限の遵守状況

- first-pass.md 保存まで未参照: STATUS.md, ROADMAP.md, ROADMAP-NEXT.md, dials/ledger.csv, ruling/results.json, member-system/work/, Gemini成果物, 既存採点表
- 保存後に参照: 上記すべて（Gemini成果物は最終報告まで参照せず）
- 参照済み（一次）: ridge/docs, ridge/src, ridge/skills, ridge/test, member-system/01〜04・scenarios・test-cases・review・xlsx

## 環境メモ

- Node.js 不在 → 自動試験・verify.mjs 実行不可（実測は payload SHA のみ、他は静的＋既存証跡）
- 原本変更なし。読み取り専用で進行。
- サブエージェント2件は同一モデル・履歴共有のため独立審査ではない（13-verification-record.md §5）。

## 成果物

`00-plan.md`, `first-pass.md`, `progress.md`, `01-executive-summary.md`〜`13-verification-record.md`。

## 残件・次回

- 実測（6環境・Hook・発動・Office・4条件比較）は環境/予算/承認が揃ってから。
- 次回再開時は基準コミットと run を照合し、`13-verification-record.md §7` の再現手順から。

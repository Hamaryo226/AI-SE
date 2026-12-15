# 12 Codex への引き継ぎ（修正順・対象・根拠・完了条件）

本監査は修正を実装していない。以下は優先順の作業指示。**変更してはいけない範囲**を各項に明記する。

---

## 0. 原則

1. **測ってから直す**。P1 の多くは「未測定」であり、コード変更ではなく試験実施が正しい対応。
2. **安全側を維持**。P0=0 は資産。承認・Hook・ロールバックを弱めない。
3. **合格の意味を混ぜない**。形式・再現・独立を区別する。
4. **公開課題の満点を汎用性の証明にしない**。

---

## 1. 修正順（P1 → P2 → P3）

### Step 1: 実測基盤（コード変更は最小）

| 対象 | 作業 | 根拠 | 変更範囲 | 完了条件 | 回帰 |
|---|---|---|---|---|---|
| `ridge/evidence/field.json` | macOS × Codex CLI の E01–E03 を実測 | A-01 | 記録の追加のみ | 3/66 の記録 | `field-coverage.mjs` |
| `ridge/docs/field-coverage.md` | 発動測定の手順を追記 | S-01 | 文書のみ | 15×20 の記録 | リンク検査 |
| `ridge/tools/verify.mjs` | テストの型（独立/再生成/形式/決定性）を集計 | T-01/T-03 | 出力に型を追加 | 型別件数 | `verify.mjs --check` |
| `member-system/test-cases.md` | T28/T30/T48 を分割 | M-01 | 試験IDの追加 | 各条件が独立 | 全試験 |

**変更してはいけない**: `hook.mjs` の既定拒否、`distribution.mjs` のロック・補償、`approval.mjs` の権限照合。

### Step 2: 独立性

| 対象 | 作業 | 根拠 | 変更範囲 | 完了条件 | 回帰 |
|---|---|---|---|---|---|
| 15 `skills/*/SKILL.md` | 追試の正解を別領域へ分離 | S-03 | 正解の移動のみ | 盲検記録 | `skills.test.mjs` |
| `test/trace.test.mjs` 等 | 優先5件を独立オラクルへ | T-01/T-02 | テストのみ | 独立期待値 | `verify.mjs` |
| `ruling/` | 別業務の A/C/D 各3回 | F-01/F-02 | 新規記録 | 教材非依存の判定 | `results.json` |
| `ridge/evidence/hook-coverage.json` | SEC-053 の再検証 | G-01 | 記録 | 異常系で阻止 | `hook-coverage.test.mjs` |

### Step 3: 判定可能性

| 対象 | 作業 | 根拠 | 完了条件 |
|---|---|---|---|
| `member-system/01-requirements.md`〜`04` | T21 通知、T42 追跡項目、T51 可読性、T38 再開方式、T14 GET 400 を確定 | M-02 | 一意に合否可能 |
| `member-system/scenarios.json` | 全52件の初期化データ | M-03 | 同一 baseline から再現 |
| `member-system/scenarios.json` | `expected` を別ファイルへ | M-06 | 盲検実施 |

### Step 4: 成果物・受入

| 対象 | 作業 | 根拠 | 完了条件 |
|---|---|---|---|
| `ridge/evidence/office.json` | 実 Office で A06 | S-04 | 実測記録 |
| `member-system/review.md` | 人間の最終受入 | G5 | 判定・日付・記録番号 |
| `README.md` | 版の強制表示 | A-04 | 混用を機械検出 |

---

## 2. 各 P2/P3 の最小修正

| ID | 最小修正 | 変更範囲 | 完了条件 |
|---|---|---|---|
| A-03 | 主要5〜7役の導入ガイド追加 | docs | 役割選択の実測 |
| S-05 | 共通「操作の範囲」のテンプレート化 | 生成側 | 重複削減・内容一致 |
| F-03 | 手順4を小見出しに分割 | 改訂候補 SKILL.md | 同一内容で可読性向上 |
| F-04 | レポートに検査種別を表示 | `skill-review`/`factory` | 「合格」の型が明示 |
| T-04 | 環境差を比較対象に含める or 依存を明示 | `verify.mjs` | 複数環境で再現 |
| M-04 | F09 に別要求IDの二重消込試験 | `test-cases.md` | 受入条件と1対1 |
| M-05 | 期待値の由来を表示 | `test-cases.md` | 設計由来／独立を区別 |
| D-01 | 908・独立観点・反復を併記 | `STATUS.md`/`ledger` | 誤読しない表示 |

---

## 3. 受入条件（v1.0.0）

1. P1 8件が「解消」または「既知課題として受容」。
2. P0 が 0 のまま。
3. 6環境 E01–E11 の記録、Hook の実測、発動測定、実 Office、人間受入。
4. Skill Factory の別業務再現。
5. 自動試験の型別集計と独立期待値の比率目標。
6. 会員管理52試験の実施と重大障害0。

---

## 4. 回帰試験

- `node ridge/tools/verify.mjs --check`（3回反復）。
- `ridge/test/hook-assurance.test.mjs`、`hook-coverage.test.mjs`。
- `ridge/test/distribution.test.mjs`、`upgrade.test.mjs`。
- `ridge/test/approval.test.mjs`、`policy-continuity.test.mjs`。
- `member-system` の分割後全試験。
- `dials/ledger.csv` の再集計（908行、固有ID、887/1/20）。

---

## 5. 変更してはいけない範囲（明示）

- `src/hook.mjs` の「許可時は中立 `{}`、拒否時のみ deny」原則。
- `src/distribution.mjs` の原子コミット・ロック・ドリフト・逆順補償。
- `src/approval.mjs` の署名検証と権限照合の分離、`hold` の扱い。
- `src/policy.mjs` の4階層解決と競合検出。
- 既存の合格記録・旧判定（履歴として保全）。
- 公開課題を最終評価に転用しない方針。

---

## 6. 注意

- 本監査の得点（54.1/82.2）は**設計の質**であり、修正で直ちに上がるものではない。実測が入って初めて変わる。
- 「未検証」を「不合格」に読み替えない。P1 は欠陥ではなく証拠の欠落。
- 修正後は必ず `verify.mjs --check` と台帳再集計を行い、型別の合格を記録する。

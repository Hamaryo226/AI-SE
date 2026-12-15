# 13 検証記録

監査の再現手順・実行環境・コマンド・結果・制約を記録する。

---

## 1. 実行環境

| 項目 | 値 |
|---|---|
| モデル名 | DeepSeek V4.1 Flash Free |
| 提供元 | opencode（`deepseek-v4.1-flash-free`） |
| 監査日時 | 2026-12-15 06:38 JST（開始） |
| OS | macOS 27.2.1（Build 26B131, arm64） |
| Node.js | **未検出**（`node` / `npm` とも PATH に無い） |
| Python | 指示書 §1 により不使用 |
| シェル | zsh（読取系コマンドのみ） |
| サブエージェント | 2件（同一モデル・履歴共有。独立審査ではない） |

---

## 2. 基準の固定

```sh
cd /Users/ryota/Desktop/DevApp/AI-SE
git rev-parse HEAD
# 871f47845758076e4bc77951b59558d6d4ff6b71

git rev-parse --verify '871f478^{commit}'
# 871f47845758076e4bc77951b59558d6d4ff6b71

git status --short
# ?? cache/
# ?? cross-review/
# ?? member-system/work/03-lookup/
# ?? member-system/work/03-result.md
# ?? member-system/work/04-findings.md
# ?? member-system/work/04-regression.md
# ?? member-system/work/05-rehearsal.md
# ?? prompts/
```

- 追跡ファイルの改変なし。工程03以降の未追跡物は評価対象外（§1）。
- 原本は変更していない。新規作成は `cross-review/opencode-deepseek-v4-1-flash/871f478/run-01/` のみ。

---

## 3. 実測した検証

### 3.1 配布物の完全性（唯一の実測）

```sh
cd ridge
awk -F'"' '/^  "/{print $2" "$4}' src/payload.json |
while read -r p h; do
  a=$(shasum -a 256 "$p" | cut -d' ' -f1)
  [ "$a" != "$h" ] && echo "MISMATCH $p expected=$h actual=$a"
done
# 出力なし（全件一致）
```

- 結果: **50/50 一致**。内訳は役割24、SKILL.md 15、参照資産9、runtime 2。
- 証拠区分: 実測。確信度: 高。

### 3.2 台帳の再集計

```sh
cd /Users/ryota/Desktop/DevApp/AI-SE
tail -n +2 dials/ledger.csv | cut -d, -f4 | sort | uniq -c
# 1 "不合格"
# 887 "合格"
# 20 "未検証"

tail -n +2 dials/ledger.csv | cut -d, -f2 | sort -u | wc -l
# 908

tail -n +2 dials/ledger.csv | wc -l
# 908
```

- 結果: 908行、固有ID 908（`uniq -d` で重複0）、887合格・1不合格・20未検証。
- 不合格は `SK-ai-se-skill-factory-J08` の1件。
- 未検証の内訳: スキル作成7（N01–N04, O07, O08, SK-product-suite）、Hook・セキュリティ2（SEC-053, SEC-056）、納品物品質11（DOC-*）。
- 証拠区分: 実測（再集計）。確信度: 高。

### 3.3 テスト規模

```sh
cd ridge
ls test/*.test.mjs | wc -l          # 86
grep -rhoE "\btest\(" test/*.test.mjs | wc -l   # 486（静的）
grep -rhoE "\bassert\." test/*.test.mjs | wc -l # 2361
grep -rl "spawnSync" test/*.test.mjs | wc -l    # 37
grep -rl "readFileSync" test/*.test.mjs | wc -l # 59
```

- 実行時512ケースは `ridge/evidence/local.json` の既存記録（本監査は未実行）。

### 3.4 Skill Factory の差分

```sh
diff -u \
  ridge/skills/ai-se-skill-factory/SKILL.md \
  ruling/proposal/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md
```

- 差分は3箇所: 版表示（8行目）、手順4（31行目）、審査メモ（39行目）。
- `references/` 3点は同一。
- 全文は `04-skill-factory-review.md` に引用。

### 3.5 会員管理の算術

手計算（電卓相当）で再検算:

- 1,005＋8,499＋5,000＋1,100 = 15,604
- floor(1,005÷10)=100 → 1,005−100 = 905
- 905−400=505 → 505−505=0
- 16h×30日=28,800分、0.1%=28.8分
- 8桁＋10桁=18バイト、`00001234`＋`0000001005`=`000012340000001005`
- 15,604＋1,005=16,609、1,005＋1,005=2,010

すべて原票と一致。

### 3.6 正本 Excel の確認

- `acceptance.xlsx` を `unzip -p` で読み取り専用展開（サブエージェント実施）。
- 「受入試験」シートの B〜G 列から T01–T52、C 列から要件IDを抽出。
- T07/T20/T28/T30/T33 の行（12/25/33/35/38）を確認。
- 52件すべて H列「未実施」。

---

## 4. 実行できなかった検証

| 検証 | 理由 | 代替 |
|---|---|---|
| `node ridge/tools/verify.mjs --check` | Node.js 不在 | 既存 `evidence/local.json` を参照 |
| 全 `.test.mjs` | Node.js 不在 | 静的読解・件数集計 |
| `ai-se.mjs` CLI | Node.js 不在 | ソース読解 |
| 3製品×2OS 実測 | 環境・承認なし | 既存 `field.json`（0/66） |
| 実 Office | 環境なし | 既存 `office.json`（0/24） |
| 実 DB・実プロキシ | 指示書 §1 で禁止 | 設計読解 |
| 4条件比較 A/B/C/D | 公式版未取得・予算不明・分離不可 | `11-comparison.md` に計画を分離 |

---

## 5. サブエージェント

| 用途 | セッション | 独立性 |
|---|---|---|
| テストスイート監査 | `ses_d8981863effeZlv16HUMR6V5Rr` | 同一モデル・履歴共有。独立審査ではない |
| 会員管理要件監査 | `ses_d8981863dffeb2l1baeun9C3f3` | 同上 |

- 両者には「期待値を先に作り、証拠区分を明示する」よう指示した。
- 本監査は結果を鵜呑みにせず、主要な数値（86ファイル、22要件、52試験、908行）を自分で再集計して一致を確認した。

---

## 6. 参照した主なファイル

- `ridge/docs/requirements.md`, `acceptance.md`
- `ridge/README.md`, `docs/hook-coverage.md`, `docs/scoring.md`, `docs/verification.md`, `docs/field-coverage.md`
- `ridge/src/{distribution,approval,policy,hook,factory,evaluation,skill-review,revision}.mjs`
- `ridge/src/payload.json`, `ridge/tools/{verify.mjs,sources.json}`
- `ridge/skills/*/SKILL.md`（15本）、`references/{evaluation,cases}.md`
- `ridge/evidence/{local,field,office,hook-coverage,hook-assurance}.json`
- `dials/ledger.csv`, `STATUS.md`, `ROADMAP.md`, `ROADMAP-NEXT.md`
- `ruling/README.md`, `ruling/results.json`, 改訂候補 `SKILL.md`
- `member-system/01`〜`04`, `scenarios.json`, `test-cases.md`, `review.md`, `acceptance.xlsx`
- `member-system/work/01-review.md`, `01-trace.md`（既存指摘の照合用）

---

## 7. 再現手順（要 Node.js）

```sh
cd /Users/ryota/Desktop/DevApp/AI-SE
git rev-parse HEAD   # 871f478 であること

# 配布物の完全性（本監査と同じ）
cd ridge
awk -F'"' '/^  "/{print $2" "$4}' src/payload.json |
while read -r p h; do
  [ "$(shasum -a 256 "$p" | cut -d' ' -f1)" != "$h" ] && echo "MISMATCH $p"
done

# 自動試験（3回反復）
cd /Users/ryota/Desktop/DevApp/AI-SE
node ridge/tools/verify.mjs --check

# 台帳の再集計
tail -n +2 dials/ledger.csv | cut -d, -f4 | sort | uniq -c

# Skill Factory 差分
diff -u ridge/skills/ai-se-skill-factory/SKILL.md \
  ruling/proposal/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md
```

---

## 8. 制約と限界

1. **実測はほぼゼロ**。設計の質は評価できるが、実運用の質は評価できない。
2. **同一モデルのサブエージェント**は独立審査ではない。
3. **既存証跡への依存**。`evidence/*.json` は自己生成を含み、独立正解ではない。
4. **会員管理52試験は未実施**。算術整合は確認したが、合否は不明。
5. **4条件比較は未実施**。優位性は主張しない。
6. **環境差**。macOS arm64 のみ。Windows・他製品は未確認。

---

## 9. 成果物一覧

`00-plan.md`, `first-pass.md`, `progress.md`, `01`〜`13`。すべて `cross-review/opencode-deepseek-v4-1-flash/871f478/run-01/` 配下。原本は未変更。

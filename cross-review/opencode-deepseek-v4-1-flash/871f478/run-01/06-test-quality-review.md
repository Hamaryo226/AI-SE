# 06 テスト品質レビュー

対象: `ridge/test/` 86ファイル、`ridge/tools/verify.mjs`、`ridge/evidence/local.json`。配点15。

- 実行環境に Node.js が無いため、**テストは一切実行していない**。以下は静的確認と既存証跡の分析。
- 本監査で実測したのは `payload.json` 50件の SHA-256 のみ。

---

## 1. 独立再集計（実測に近い確認）

| 指標 | 実測値 | 方法 |
|---|---:|---|
| テストファイル | **86** | `ls test/*.test.mjs \| wc -l` |
| 静的 `test()` 呼び出し | **486** | `grep -rhoE "\btest\("` |
| 実行時ケース数 | **512**（既存証跡） | `evidence/local.json` の `trials[].passed` |
| `assert.*` 呼び出し | **2,361** | `grep` |
| `assert.throws` | **309** | 異常系が多い |
| `assert.deepEqual` | 546 | |
| `spawnSync` 使用ファイル | 37 | CLI 統合試験 |
| `readFileSync` 使用ファイル | 59 | 証跡・fixture 参照 |

- 486 → 512 の差は `for(const product of products)test(...)` などのループ展開。
- `verify.mjs` は 3回実行し、TAP の `ok` 行数とハッシュの一致を要求。SKIP/TODO は1件でも失敗。
- **テスト量は十分**。問題は量ではなく**期待値の由来**。

---

## 2. 期待値の独立性（配点4 → 1.6）

テストを「期待値の由来」で4類型に分けた。

### (a) 独立した期待値（仕様から導いたハードコード）

- `test/resources.test.mjs:28-33` — N01〜N04 の閾値を直接照合。
- `test/core.test.mjs:21-24` — `commands` / `denyTools` / `conflicts` を列挙。
- `test/approval.test.mjs:41-47` — `verified` / `deny` を仕様通りに列挙。
- `test/affiliation.test.mjs:18-22` — `observed:[1]`, `gap:[0,1,2]`。
- **独立オラクルを内製した良質な例**:
  - `resources.test.mjs:188-208` — 256通りを定義から再計算。
  - `pairs.test.mjs:69-96` — 6,561通りを独立計算。
  - `affiliation.test.mjs:85-95` — 81通りを総当たり。
  - `relay-delta.test.mjs:104-118` — 512×8 を単純固定点計算と比較。
- 概算 **50ファイル前後**が主要検証を独立期待値で行う。

### (b) 保存証跡の再生成一致（変更検知であり正しさの証明ではない）

`evidence/*.json` を「正解」として、同じ生成関数の出力と比較するもの。**17〜20ファイル**。

- `hook-assurance.test.mjs:11` — `JSON.stringify(report) === saved`
- `hook-coverage.test.mjs:15` — 同上
- `trace.test.mjs:15-16` — `tools/lab-trace.mjs` を再実行して `deepEqual`
- `versioning.test.mjs:104-106` — `factoryChecks()` と保存物
- `story.test.mjs:175-177` — `replay()` と保存物
- `decision.test.mjs:10-11` — `render()` と HTML
- `conflicts.test.mjs:31-32`, `transfer-check.test.mjs:11-12`, `scope-evidence.test.mjs:12-13`, `inquiry.test.mjs:21-22`, `quay.test.mjs:9-10`, `install-check.test.mjs:18-19`, `project-isolation.test.mjs:36-39`, `duties-integration.test.mjs:11-14`, `integration.test.mjs:95-100`, `office.test.mjs:159-160`, `results.test.mjs:50-56`。

**問題**: 実装が最初から一貫して誤っていれば、証跡も同じ誤りで保存され、テストは通る。実装変更後に証跡を再生成・コミットすれば `--check` も通る。これは**仕様のオラクルではなく回帰ピン**である。

### (c) 存在・非空・キー集合のみ

- `document-links.test.mjs:12-13` — リンク先が一覧に存在するかだけ。
- `evaluator.test.mjs:31-34` — キー集合と文字列長。
- `trace.test.mjs:26-28` — 各欄が非空かだけ。
- `skills.test.mjs:22-25` — front matter の存在・長さ・重複なし。

純粋に存在チェックだけのファイルは少ないが、「存在＋形式」で実質を担保しない部分がある。

### (d) 合成・モック専用

- 全テストがオフライン・合成入力（`verify.mjs:1`）。
- `hook-assurance.test.mjs` は `SYNTHETIC_ONLY`、`hook-coverage.test.mjs` は `FIXTURE_ONLY`。
- `distribution.test.mjs:66-73` は `t.mock` で書込故障を注入。
- `search.test.mjs:19-34` は `vm` 上で偽 jQuery。
- `contracts.test.mjs:38-62` はソース文字列の `.includes(...)` のみ。
- `windows-office.test.mjs:1` は「Static contracts only. 実際に PowerShell や Office を起動しない」。

**評価**: 2/5（1.6点）。良質な独立オラクルと、自己成就・形式チェックが混在し、**レポート上で区別されていない**。

---

## 3. トートロジー（機能が壊れても通る）テスト

| 類型 | 例 | 何を保証しないか |
|---|---|---|
| 同一関数の再呼び出し | `hook-assurance.test.mjs:6,12` の `hookAssurance()==report` | 関数が常に同じ誤値を返しても通る |
| 同上 | `hook-coverage.test.mjs:11,16` | 決定性のみ |
| 同上 | `routing-cases.test.mjs:20-24` | 同上 |
| CLI と同一関数 | `resources.test.mjs:241` の `JSON.parse(stdout)===assess(...)` | `assess` が壊れれば両方同じく壊れる |
| 空入力と既定値 | `field.test.mjs:63` の `report(blank)===report()` | `report()` 自体の誤りを検出しない |
| 同一モジュール内関数同士 | `versioning.test.mjs:137-138`, `hook-coverage.test.mjs:86` | 実装の一貫性のみ |
| 署名メッセージを同じ `digest` で構築・検証 | `core.test.mjs:36`, `policy-continuity.test.mjs:91-97`, `story.test.mjs:52` | `digest` が壊れても自己整合で通る |

さらに `tools/hook-assurance.mjs:54` と `tools/transfer-check.mjs:62` は**生成ツール内部**に `assert.equal(observed,expected)` を持つ。期待値がテストファイルでなく生成器に埋め込まれ、テストは生成器を再実行するだけ。

---

## 4. `verify.mjs` は何を保証するか

```
全86ファイルを3回実行
  → 非0終了で即例外（リトライなし）
  → SKIP/TODO が1件でもあれば失敗
  → tests/pass は ok 行数と一致、fail/cancelled/skipped/todo は0
  → 3回の TAP ハッシュ一致を要求
  → saved.sha256 と現在のソースを照合（変更検知）
  → saved と現在の report を比較（environment は現在値で上書き）
```

保証するもの:

- 全テストが3回とも同じ結果で通る（再現性）
- テスト実行時にソースが保存時から変わっていない（変更検知）
- 失敗・スキップがない

保証しないもの:

- 期待値が仕様に対して正しいこと
- 実製品で動くこと
- 環境差をまたいだ再現性（下記）

### 環境差の非対称（P2）

- `verify.mjs:58` は `{...saved, environment: report.environment}` で**保存時の環境を現在値で上書き**してから比較する。つまり platform/arch/node 版の差は比較対象外。
- 一方、テスト本体は環境依存:
  - 46ファイルが Node 24 の `mkdtempDisposableSync` / `using` を使用。
  - `deploy-audit.test.mjs:111` など `process.platform!=='win32'` 分岐。
  - `approval.test.mjs:78`, `policy-continuity.test.mjs:88`, `story.test.mjs:51`, `transfer-audit.test.mjs:51` が `Date.now()±60000` の実時刻依存（境界付近でフレークし得る）。
- 結果: **保存記録上は環境差を許容するが、実行自体は環境差で落ち得る**。クロスプラットフォーム再現性は保証されない。

### `evidence/local.json` の自己言及

`evidence/local.json` は `verify()` 自身の出力で、配布ダイジェストから除外されている（`verify.mjs:13`）。「保存記録」は自己生成・非改ざん検知であり、独立した正解ではない。

---

## 5. 件数と品質観点の混同（P2）

- `dials/ledger.csv` は **908行・固有ID 908（重複0）**、887合格・1不合格・20未検証。本監査で再集計し、STATUS の記載と一致した。
- ただし 908 は「独立した品質観点」ではなく、**基準を細分化した検査項目の累計**。設計目標 3,420 との差 2,512 も別管理。
- 「512試験を3回通過」は **512ケース×3反復**であり、独立した品質観点 512 ではない。
- **評価**: 件数の多さを品質の高さと読むと誤解する。区別が必要。

---

## 6. 期待値の独立性に関する追加証跡

- `member-system/work/04-regression.md:88-93`（未追跡の作業メモ）は「比較を1つ外しても既存74件が全通過」という**検出力不足を実測**している。本監査は再実行していないが、懸念を裏付ける。
- `verify.mjs` の `saved.sha256` 照合は強力だが、**証跡を再生成してコミットすれば通る**ため、改ざん検知ではない。

---

## 7. テスト品質の所見

| ID | 重要度 | 所見 |
|---|---|---|
| T-01 | P1 | 17〜20ファイルが保存証跡の再生成一致。正しさの証明ではない |
| T-02 | P1 | 同一関数再呼び出し・生成器内 assert などトートロジーが多い |
| T-03 | P2 | 期待値の由来（独立／再生成／形式／決定性）がレポートで区別されない |
| T-04 | P2 | `verify.mjs` は環境差を比較時に無視するが、実行は環境依存 |
| T-05 | P2 | 908項目・512試験を品質観点と混同し得る |
| T-06 | P2 | 実製品・実 Office・実 DB を実行しない（設計上の制約） |

**評価**: 確認済み **8.5 / 15**。良質な独立オラクル（resources/pairs/affiliation/relay-delta）は維持すべき。一方、**「合格」の意味を型分けして表示する**ことが最優先の改善。

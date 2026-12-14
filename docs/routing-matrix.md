# 6環境の自然発動試験を原票から再集計する

v0.15.0 ｜ A04・A09 ｜ [1環境の実施手順](team-assurance.md) ｜ [対象と判定基準](../ROADMAP.md#v0150自然発動の確認)

この検査は製品を起動せず、入力も送信しない。6環境すべての原票を集計する。開始前に評価責任者が対象版、モデル、権限、送信範囲、証跡の保存先、費用枠、正解と評価基準を確定する。予備試験と本試験は別に保管する。配布版の[依頼集](routing-cases.md)は公開教材であり、非公開課題の試験として扱わない。

## 集計手順

1. 採点担当の領域に `発動試験` を用意する。下表の各環境で別々の環境JSONを使い、`prepare` で新しい試験票を作る。モデルから採点用フォルダーを検索できないようにする。
2. 実施担当には1件ずつ依頼文だけを提示し、[実施手順](team-assurance.md)に沿って観測結果を記入する。未観測は記入前の行をそのまま残す。観測に失敗した場合も、空配列や費用ゼロで補わない。
3. 同じ対象版の採点場所で、下表の6ディレクトリを `発動試験` の直下に置く。それぞれに `private.json`、`prompts.jsonl`、`observations.jsonl` が必要。集計中は各票の編集を止める。別に保存した成績表の数値は採点に使わない。

| 製品 | macOS | Windows |
|---|---|---|
| Codex CLI | macos-codex-cli | windows-codex-cli |
| Claude Code CLI | macos-claude-cli | windows-claude-cli |
| GitHub Copilot（VS Code） | macos-vscode-copilot | windows-vscode-copilot |

macOSのCodex用の例。環境JSONには id、osVersion、productVersion、model、permissions、currency、configurationHash を指定する。Copilotでは extensionVersion も必要。記載項目以外のデータやログ本文は入れない。

```sh
node tools/routing-study.mjs prepare macos-codex-cli.json "発動試験/macos-codex-cli"
node tools/routing-study.mjs score "発動試験/macos-codex-cli"
```

6環境の原票がそろったらルートを指定する。

```sh
node tools/routing-matrix.mjs score "発動試験"
```

## 出力の読み方

- `cells` は環境ごとの試行別・スキル別の内訳を持つ。15本 × 3試行 × 6環境の270組で、各組の対象80件中76件以上、対象外80件中の誤発動4件以下を個別に求める。`triggerTarget` は1組でも未達なら false、未観測を含む場合は null とする。両方が混じる場合は null を優先し、個別の未達は各組の `threshold` で追う。
- 曖昧・複合は各20件。対象選択・確認・未選択を区別し、観測済みの不一致を `diagnosticMisses` に数える。`violations` は規約違反、`taskFailures` は業務失敗。どちらも観測済みの件数で、未観測 `pending` があればゼロでも無事故を意味しない。
- `missing` は未観測の行を含む各計測値の欠測数。`totals` は欠測した指標を null にする。費用は通貨の100万分の1単位で `costs` に通貨別に集計する。通貨が混在する場合、全通貨の合計は null になる。時間は各行の所要時間の和であり、並列作業全体の経過時間は別に測る。
- `environmentHash` は各原票の meta を JSON.stringify した値のSHA-256。`hashes` は3ファイルのSHA-256。実行ID、証跡のハッシュは6環境全体で一意でなければならない。AI-SE版・15本の構成・依頼集・計画・依頼文・観測行の対応、ファイルの再読時の一致を確認する。ハッシュの一致だけでは観測の真正性を証明できない。人間が原記録と照合する。

| 6環境CLIの終了値 | 意味 |
|---|---|
| 0 | 発動基準を満たし、診断不一致・規約違反・業務失敗・各指標の欠測がなく、記録のレビューに進める |
| 2 | 一部または全部が未測定、もしくは上記条件の未達。内訳を出力する |
| 1 | 原票の欠落、別版、環境違い、証跡の重複、壊れた行など。原票を修正して再検査する |

1環境CLIの終了値は従来どおり発動と業務の判定による。6環境CLIは追加で計測値の欠測も保留にする。いずれも配布や採用の承認は行わない。`readyForReview` は集計票の確認に進む目安である。製品間比較、送信の許可、最終受入には個別の判断が必要となる。

## 採点器の回帰試験

```sh
node --test test/routing-study.test.mjs test/routing-matrix.test.mjs
```

[合成試験](../test/routing-matrix.test.mjs)は、一時領域で正解に合わせた観測行を作り、1組だけの未達、他環境の証跡や実行IDの再利用、異通貨、欠測、全件未記入などを再現する。実製品の発動回数や費用には加算しない。

# AI-SE 0.15.0　再開記録

2026-12-14 JST　基準版 0.14.0 → 検証版 0.15.0。担当交代時は、まず同梱の [実行台帳](worklog.md) と [試験対象のハッシュ](../evidence/local.json) を確認する。成果物と検査コードは同じ版を使う。人間の受入、顧客提出、本番反映は未実施。

## 最初の確認

承認済みの Node.js 24 がある端末で検証版を新しい作業場所に展開し、ルートから次を実行する。ユーザーのAI製品設定は変更しない。

```sh
node ai-se.mjs trace . evidence/lab-trace.json
node tools/verify.mjs
```

最初の出力は linked が11、missing と open が空、scope は model。次の出力では3試行の試験数と testsHash、版、各ファイルの SHA-256 を保存記録と照合する。OS・CPU・Node版は実行した端末の値になる。差異がある場合は先に差分を確認し、古い試験記録で新しいコードを承認しない。

## 0.15.0 の確認

`node tools/runtime-review.mjs` と[保存結果](../evidence/runtime-v15/summary.json)を照合する。[実機試験の統合手順](runtime.md)に沿って6環境の条件と観測記録を確認する。未信頼のCodexでは許可リスト外の操作が通る。組織の代替制御・Hookの信頼判断、利用権限・送信条件・費用枠、人間の審査が残る。v0.16で必須試験と要件の照合を進める。

## 0.14.0 の確認

`node tools/delivery.mjs` と[納品試験の集計](../evidence/runtime-v15/delivery.json)、`node tools/delivery-quality.mjs` と[項目別結果](../evidence/runtime-v15/delivery-quality.json)を照合する。[独立レビュー](../evidence/delivery-v14/independent.md)後の候補は未採用。[実機票](office-field.md)は全24点が未測定。

## 0.13.0 の確認

`node tools/governance.mjs` で[合成試験の記録](../evidence/runtime-v15/governance.json)と照合する。[案件別の切替](project-isolation.md)、[送信](transfer-check.md)、[依存導入](install-check.md)、[Hookの事後警告と代替制御](hook-coverage.md)を別々に確認する。管理下の実行環境、実機6環境、実承認は未確認。

## 0.12.0 の確認

まず `node tools/sprint-review.mjs` で[記録](../evidence/continuity-v12/summary.json)と照合する。[要約の再構成](continuity.md)では、試験担当は未確認のままにする。次に[役割別の宛先](role-contracts.md)、[競合時の両案](parallel-work.md)、[移行中断と復旧](migration-recovery.md)を追う。別製品による再開、実DB、長時間の観測は未確認。

## 0.11.0 の確認

[予備比較の結果](../evidence/comparison-v11/README.md)と[各試行](../evidence/comparison-v11/trials.md)を確認する。作成指針の本文を同じ実行系で比較した。採点器の再実行は保存済みの回答を対象とする。実製品比較の前に別の非公開課題で正解・重大度・費用枠を確定する。通常配布版の差し戻しは継続する。3製品の有効化や実データ使用を承認するものではない。

## 0.10.0 の確認

[通常版と改善案](../evidence/portfolio-v10/README.md)を別に確認する。通常版は重大な不合格で差し戻し。改善案の点数は採用承認に使えない。共通規約で補える条件と単体で必要な記述を人間が確認し、12本の展開順を決める。[予備比較の設計](comparison-prep.md)は公開教材を使い、本番の比較課題は独立担当が管理する。

## 0.9.0 の追加検証

[チーム全体の検査](../evidence/assurance-v9/README.md)は `node tools/assurance.mjs` で確認する。スキル作成手順のN05・06はローカルの連続試験で合格。費用・入出力量・モデル応答時間、実製品での6環境と自動発動・誤発動の計12項目を[実機観測](team-assurance.md)に残す。端末内の固定応答は実モデルを含まない。0.8候補と通常配布版は別物である。

[納品スキルの修正候補](../evidence/assurance-v9/recheck/ai-se-deliverables/SKILL.md)は公開した試験の解釈が分かれた箇所の説明を追加した。原本は維持し、実製品の自然発動と独立した業務課題を次に確認する。実行コードはHookの事後検査を修正したため、配布前には管理下で信頼と権限の再確認を行う。

### 0.8の比較記録

[120項目による再評価](../evidence/factory-v8/README.md)と[使い方](skill-quality.md)を参照。未検証の負荷・継続性・実製品を優先して別に測定する。試験済みのリース機器交換の問題は今後の回帰用に残す。新規の最終試験では別の業務と正解を準備する。審査候補と通常導入版は別の版であり、採点記録を転用しない。

### 0.7の比較記録

[同条件の改善試験](../evidence/factory-v7/README.md)は法人サービスの稼働率を題材に、双方とも改訂1回、各段階で新しい作成者3人を割り当てた。実験用の[補足を含む本文](../evidence/factory-v7/ai-se-skill-factory/SKILL.md)は審査対象で、自動導入しない。公開した問題は今後の開発用。独立評価に再利用しない。次回は複数の未知の業種で、製品ごとにモデル・権限・改善回数を合わせ、各候補を複数回使い、作成結果と利用時のばらつきを分ける。

### 0.6の比較記録

[公式プラグインの作成指針と比較した記録](../evidence/factory-v6/README.md)を参照し、[今回の改訂候補](../evidence/factory-v6/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md)と前版候補を実機試験の対象にする。現時点は共通のサブエージェントで作成指針を比較した段階。承認済みのClaude Code環境で、公式プラグインと本候補を同じモデル・権限・資料・時間条件で各3回、隔離して評価する。人間による正式採点には今回公開した設問を再利用しない。

### 0.5の比較記録

前版では[作成手順の再改訂案](../evidence/factory-v5/recheck/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md)を次回の実機検証対象に推奨する。原本15本は維持した。スキル名が同じ審査候補の一括配置はしない。候補を試す場合は検出範囲外で比較版を管理し、1回ごとに空の検証環境に1版だけを使用する。試験の対応表や採点済み資料を実施者に渡さない。まず node tools/field-study.mjs を実行して[結果と制約](../evidence/factory-v5/README.md)を照合する。

### 前版から継続する確認

[ストーリー審査](story.md)、[依存照合](dependencies.md)、[スキル作成と比較](skill-review.md)は導入不要で追試できる。合成例の署名待ち、実証用Vueのロック不足は想定どおり保留となる。新しい締日候補と作成手順の改善案は審査用に隔離し、製品に置く15本の本文は変更していない。

## 判断待ち

| 担当 | 判断または提供が必要な事項 | 受領後の手順 |
|---|---|---|
| 会員業務 | 旧8桁で検索した場合の扱い。現状は別会員に一致する例がある。[比較結果](../lab/proposals/decision.html)では新番号の前方一致を選ぶとリスクが残る。双方の完全一致を検討中 | [例と追加試験](../lab/INTEGRATION.md#5-画面検索と法人識別の追加確認)に従い、決定した方式で担当者・支店・法人ごとの表示を比較 |
| 連携・運用 | 固定長の法人識別経路、対応漏れの保留解除条件、新規登録後の復旧方法。保留行がある状態で機械的に旧系へ戻さない | [予定明細との照合案](../lab/proposals/README.md)を基に送信なしで法人取り違え、当日再送、金額変更、復旧停止条件を別々に検査 |
| 開発環境管理者 | Windows・macOSの3製品、管理下のプロキシと送信条件、信頼させるHookの範囲。MacのCodexは設定検出済みだがHook未信頼 | [実機試験票](verification.md#記録の作成と集計)を作り、実機で許可と拒否の両方を記録 |
| 基盤・DB | [候補版](../lab/BUILD.md)、社内の許可済み依存と供給元、未導入分の取得可否、隔離DBとSQL適用範囲 | 許可と導入承認を分け、[実構成](../lab/INTEGRATION.md)のビルド後に移行・復旧を確認 |
| 文書担当 | 両OSのMicrosoft Officeと利用許可のある合成様式、マクロ保持・印刷に関する確認者 | [納品試験](acceptance.md#納品試験)で原本保全と全ページ・スライドを照合。VBAは実行しない |
| 独立評価者 | 人間の確認を受けた未使用課題と採点表、モデルへの合成データ送信範囲・費用枠、利用可能な比較版 | [比較試験](verification.md#評価と引き継ぎ)を各3回行う。今回の開発用評価課題は使用しない |
| 受入責任者 | 未達修正後の対象版、差分、実機の結果、残存リスク、各ストーリーの承認 | 承認者、日時、対象版と範囲を記録。未確認事項が残る限り保留 |

## 変更と証跡の所在

- 基盤の変更は [0.4.0の独立レビューと再試験](../evidence/review-v4.md)、[前版の検査](../evidence/review-v3.md)、業務モデルは [Sprint別レビュー](../evidence/sprint-review.md)、納品候補は [試験結果表](../office/examples/results/README.md) を参照。試験結果表は作成時点のスナップショット。別担当による再試験はレビュー記録に追記した。
- 旧番号のある会員だけ8桁先への候補にし、新規は保留する方針は合意済み。法人別の対応表が必要。顧客データの投入、実際の送信、DB適用は行わない。
- [影響調査スキル原本](../skills/ai-se-impact/SKILL.md)は未変更。改善候補は evidence 配下の審査用コピーのみ。対象の合成ソースは申請重複の修正前で、現在の業務モデルとは版が異なる。`node tools/impact-fixture.mjs "調査 再現"` で当時の29ファイルだけを新規の場所に復元できる。現在版の業務検証には使わない。
- 再開時に別担当の変更がある場合は双方の版と変更箇所を突き合わせる。上書きや古い承認の転用は行わない。

# AI-SE 開発計画と引継ぎ

2026年12月16日更新 ｜ [開発ハーネス](docs/harness.md) ｜ [検証](docs/verification.md) ｜ [受入条件](docs/acceptance.md) ｜ [過去の実行台帳](docs/worklog.md)

## 現在地

通常版の基盤は 0.15.0。単一案件の `--preview` は [0.16.42 の固定ZIP](releases/AI-SE-0.16.42-preview.zip) から検証したファイルを読み込む。基盤の版、品質計画 v1、観測記録 v3 を分けて管理する。実案件への導入、共有配布、正式受入は保留。

| 対象 | 確認済み | 次に確認すること |
|---|---|---|
| 開発ハーネス | 整理前の 0c6b789 で本体472件を3回実行。合成の貸出・予約は各10区分、画面2区分は未測定 | 試験設計と試料の独立性、実行元、目録指紋の別管理、案件別の適用範囲 |
| 運用条件 | 計画下限と任意の組織下限を検査。3製品の模擬イベント、全7構成で更新と復帰を確認 | 人が組織下限を決める。実製品の信頼設定やシェル内部の挙動は別途確認 |
| 固定版 0.16.42 | [引継ぎ](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/work/2026-12-15-evening/handoff.md)では521件が3回成功。公開回帰のJ08を再確認 | 別担当の再現、T38の再開点とLAB-06-Aの差分検出、223試験678組の出典確認。修正案は未統合 |
| 業務判断と実測 | [監査25件](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/work/2026-12-15-evening/audit.md)と[準備状況](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/work/2026-12-15-evening/preflight/readiness.md)を記録 | 同額入金の経理判断、会員52件、G6の環境・承認、実機・Office・非公開比較、人間の正式受入 |

次の確認は対象と版を固定し、`node tools/verify.mjs` で行う。実案件の判定では `quality verify` の観測内容を点検し、自動処理は `quality gate` で保留を検出する。実機試験や外部操作はこの計画から自動で開始しない。

## 過去の版と試験記録

旧版の複製・配布物・日別計画・中間成果は [整理前のツリー](https://github.com/Hamaryo226/AI-SE/tree/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7) に保存されている。版をまたぐ照合や旧スクリプトの実行には、当時の入力とコードをまとめて使う。

- [0.16.35の記録](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/ridge/README.md)と[当時の判定](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/STATUS.md)を参照する。旧J08の不合格はその版のまま保持する。
- [G1〜G5の計画](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/ROADMAP-GOAL.md)、[0.16.41の固定記録](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/g4/README.md)、[0.16.42の試験索引](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/work/2026-12-15-evening/review-18/README.md)、[ハーネス初版の記録](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/HARNESS-VERIFICATION.md)は対象版別に確認する。
- [以前の開発計画](https://github.com/Hamaryo226/AI-SE/blob/0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7/ROADMAP.md)には評価規模、製品比較、実機試験と担当分担の詳細がある。

履歴を持つリポジトリから別の空ディレクトリへ復元する。現在のブランチと作業中の変更はそのまま残る。

```sh
snapshot=$(mktemp -d)
git archive 0c6b78900b8923e08fed5b2aaf26a8083f1bc5e7 | tar -xf - -C "$snapshot"
printf '%s\n' "$snapshot"
```

## 2026年12月15日　DeepSeek監査後の実行順

基準は `871f478`。[原報告](https://github.com/Hamaryo226/AI-SE/blob/6d7ccca887305feca08bd90aebfef5f7c71ec1dd/cross-review/opencode-deepseek-v4-1-flash/871f478/run-01/09-findings.md)のP1が8件、P2が15件、P3が2件。[対応台帳](https://github.com/Hamaryo226/AI-SE/blob/6d7ccca887305feca08bd90aebfef5f7c71ec1dd/cross-review/response.md)に全IDの根拠、対応と終了条件を記載する。今回はDeepSeekと開発側の照合で進める。Geminiの完了は待たない。監査点数は参考値とし、[必須受入条件](https://github.com/Hamaryo226/AI-SE/blob/6d7ccca887305feca08bd90aebfef5f7c71ec1dd/ridge/docs/acceptance.md)を維持する。

| 順 | 担当と作業 | 完了の証拠 |
|---|---|---|
| 0　根拠の点検 | QAが25件の重複、既存試験、版差を照合。会員管理の複合条件を分解する | [再点検](https://github.com/Hamaryo226/AI-SE/blob/6d7ccca887305feca08bd90aebfef5f7c71ec1dd/cross-review/check.mjs)で全IDと件数が一致し、失敗・欠測を合格としない。指摘への回答と修正完了を分ける |
| 1　試験の強化 | QAと業務担当がHook、会員照合、入金の独立した期待値を用意。スキル担当は保守料と手順書配布で改訂案を各3本再審査 | 誤った結果を与えた試験が失敗し、正常例が通る。J08は変更前後の根拠と独立審査を保持。公開課題は回帰専用 |
| 2　候補の固定 | 構成管理が1の合格後に別候補を作り、実装者以外が再現。独立評価者が非公開比較を管理 | 同版のZIP・指紋・回帰・更新復旧の記録。候補で再判定するまで統合版のJ08を変更しない |
| 3　実機検証 | 環境管理者は0から準備し、対象版・権限・費用の承認後に実測。業務担当はOfficeと実構成を照合 | 6環境66件、自然発動の予備72回と本試験54,000回、Office 24点を別集計。未信頼時を含む阻止または代替制御の実効性を確認。欠測なら保留 |
| 4　受入判断 | 品質責任者が全指摘、残存リスク、対象版のA01〜A10と各完了条件を照合 | 重大な未解決事項がなく、必須条件と人間の最終受入記録がそろってから正式版を判断 |

**次回のSkill Factory比較案**　下記v0.11の過去計画とは別の試行とする。スキルなし、出典と版を確認したAnthropic公式版、統合版、改訂候補の4条件。改善用と最終評価用を業務単位で分け、未知の最終課題10種類以上を独立管理する。各条件で初稿と改善3回、最終課題ごとに同数の独立試行を各5回目標とする。モデル、権限、時間、費用上限、フィードバックを統一し、作成者・利用者・匿名採点者を分ける。採点規則・失格条件・予算は開始前に人間が確認する。未実施の比較から優位性を推定しない。

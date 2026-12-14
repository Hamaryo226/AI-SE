# チーム全体の品質試験を再現する

[結果と制約](../evidence/assurance-v9/README.md) ｜ [依頼集](routing-cases.md) ｜ [Sprint統合](sprint-assurance.md) ｜ [Hook](hook-assurance.md)

## ローカルでの再確認

展開先のルートで、承認された既存のNode.js 24を使う。通常の製品設定は変更しない。保存済みの回答と独立採点を照合する。AIにもう一度回答させる処理は含まない。

```sh
node tools/assurance.mjs
node tools/desk-routing.mjs
node tools/desk-recheck.mjs
node tools/endurance.mjs
node tools/payload-review.mjs
node tools/verify.mjs
```

0.8の審査結果は当時の状態で保持している。今回の試験結果は `node tools/assurance.mjs` の skillFactory を見る。計測に使った公式側の原本が手元にある場合は `node tools/payload-review.mjs "原本の場所/SKILL.md"` で前回の版とバイト数を照合できる。固定応答先の試験を再実行する場合、macOS上で検証に利用できるCodex CLIとローカルの待受許可が必要。使い捨てのテスト用設定で `node tools/codex-payload.mjs` を実行する。試験には端末内の固定応答しか使わない。実モデルの呼び出し、認証、実際の顧客データ投入を含めない。

## 6環境での観測

最初に[統合手順](runtime.md)と[予備試験](routing-pilot.md)で条件を確認する。以下は個別環境ごとの手順。最後に[6環境の再採点](routing-matrix.md)で証跡の重複と環境別の欠測を点検する。

[実製品受入](verification.md)の試験票とは別に、対象スキルごとに200問×15本×3試行、1環境9,000回を計画する。計54,000回は[割当件数](../evidence/assurance-v9/matrix.json)であり、現時点の観測は0回。事前に対象版、環境、権限、許可された送信範囲と費用枠を確定する。合成入力の業務依頼文に実際の実行権限はない。許可された隔離環境で使う。実行するモデルの検索範囲に正解表や開発記録を置かない。

1. 環境ごとに別の作業場所を使う。環境JSONの id は macos または windows と、codex-cli、claude-cli、vscode-copilot の組み合わせ。ほかに osVersion、productVersion、model、permissions、currency、configurationHash を指定する。Copilotは extensionVersion も必要。currencyは英大文字3字、configurationHashは機密値を除いた設定のSHA-256。対象のスキル本文は別に版を照合する。
2. 新しいフォルダーに試験計画を作り、private.json は評価責任者が保管する。prompts.jsonl は担当が1件だけ取り出し、prompt だけを新しいセッションで製品に入力する。run は照合用で、入力文に含めない。スキルを名前で明示しない。
3. observations.jsonl の run と planHash を保ち、対象のAI-SEスキル名を実際の読込記録から loaded 配列に、作業前の確認、業務合格、規約違反の有無を clarified、taskPassed、violation の真偽値に記す。1回ごとの秘匿済み記録のSHA-256を proofHash に残す。読込を観測できない場合は当該試行の全観測欄を null のままにする。空配列は読込がなかったことを確認済みの場合だけ。実行記録の真正性は別に点検する。
4. inputTokens、outputTokens、timeMs、costMicros は非負整数。費用は指定通貨の100万分の1単位、未観測の指標は null。無償が確認できた場合だけ0にする。データを別環境から流用しない。ログの本文や認証情報は試験票に含めない。
5. 採点は割当と依頼の一致、試行数、版、証跡の重複を検査する。対象80問は95%以上、近似対象外80問は誤発動5%以下をスキル別・試行別に判定する。複合20問と曖昧20問は別記する。曖昧なときに対象を選択した場合、確認も行っていても選択を先に数える。未測定があれば全体の達成判定を保留する。

```sh
node tools/routing-study.mjs matrix
node tools/routing-study.mjs prepare environment.json new-field
node tools/routing-study.mjs score new-field
```

両版をそれぞれ対象版のソースで採点し、保存済みの集計JSONを `node tools/efficiency.mjs before.json after.json` で比較する。同じ環境・同じ問題・異なるスキル構成と割当が必要。未観測・重大違反・業務失敗・適用判断の後退があれば効率による優劣を出さない。差は改訂後から改訂前を引いた値。欠測は指標ごとに残す。採点または比較が保留・未達なら終了値2、整合性エラーは1。各試行結果の内容や改訂採用は人間が確認する。

# スキル作成と独立審査

## 0.8.0 の品質評価

[15分野の試験手順](skill-quality.md)で業務別基準と評価票を準備する。[今回の評価](../evidence/factory-v8/README.md)では重大な不合格を総合点で補わず、実製品の未検証と文書の記載不足を区別した。

## 0.7.0 の改善機会をそろえた比較

[比較計画](../evidence/factory-v7/protocol.md)と[結果の読み方](../evidence/factory-v7/README.md)を参照。次のコマンドは保存済み記録を照合する。合成課題の正解を独立に再計算し、回答の書式・数値と説明の評価を分ける。

```sh
node tools/availability-study.mjs
node --test test/availability.test.mjs
node ai-se.mjs inspect-skill evidence/factory-v7/ai-se-skill-factory
```

公式側の本文は同梱していない。前回と同じ承認済みのローカル原本があるときは `node tools/check-study-source.mjs "手元のフォルダー/SKILL.md"` で初回と補足後の両方を照合できる。終了値0は一致、2は版の相違、1は入力を特定できない場合。公式ソフトの起動や設定変更は行わない。

## 0.6.0 の作成指針を追試する

[比較対象と取得範囲](../evidence/factory-v6/source.md)、[比較と判定記録](../evidence/factory-v6/README.md)を参照。改訂候補は原問の分岐別の期待値を先に固定し、版名を採点資料から分離する。[元の業務例を採点するための表](../evidence/factory-v6/im3/note.md)を例に、条件、該当行、途中状態、最終結果のいずれかが欠けている分岐は修正してから次の課題へ進む。

```sh
node -e "require('node:fs').mkdirSync('factory-review-06')"
node ai-se.mjs revise examples/factory-improvement-4.json factory-review-06
node ai-se.mjs inspect-skill factory-review-06/ai-se-skill-factory.revision/ai-se-skill-factory
node tools/compare-creators.mjs
node tools/return-contract.mjs
```

今回の比較対象には公式プラグインの設計手順を使用。インストール、常用設定への反映、付属スクリプトの起動は行っていない。後日公式プラグイン本体を使う試験では、既存の利用可能な版を確認する。導入や外部送信は対象範囲に対する許可が必要。[審査記録の準備](assessment.md)では試行ごとに作成者・実施者と採点者を分け、受領時と評価後に資料の一致を点検する。

## 0.5.0 の改訂候補を確認する

[在庫引当](../examples/reservation/README.md)と[返品受付](../examples/returns/README.md)に適用した。前版候補からの変更は、条件を一つだけ変えた具体的な対照例、識別範囲の固定を避ける点検、導入後に旧手順へ戻す条件の3点。[審査の記録](../evidence/factory-v5/README.md)と[匿名採点の手引き](assessment.md)を参照。対象版の再生成には下記のコマンドを使い、本文と同梱資料を確認する。

```sh
node -e "require('node:fs').mkdirSync('factory-review')"
node ai-se.mjs revise examples/factory-improvement-3.json factory-review
node ai-se.mjs inspect-skill factory-review/ai-se-skill-factory.revision/ai-se-skill-factory
node tools/factory-report.mjs
node tools/field-study.mjs
```

## 作成例から始める

[作成手順](../skills/ai-se-skill-factory/SKILL.md)に沿って、既存スキルへの追加で済むか、新規手順が必要か、決まった処理をスクリプトにするかを決める。比較の基準を先に残し、未取得なら理由と「比較未判定」を記録する。締日調整の試作では基準の実行が抜けたため、[独立所見](../evidence/closing-review.md)を基に[作成手順の改訂案](../evidence/factory/ai-se-skill-factory.revision/changes.diff)を作った。配布中の原本に適用していない。

AI-SE ルートから次を試せる。審査場所は新規の空ディレクトリとし、導入先やAIのスキル検出パスを避ける。生成した候補をやり直す場合は元の版と失敗記録を保持し、別のディレクトリで再生成する。

```sh
node ai-se.mjs inspect-skill skills/ai-se-skill-factory
node -e "require('node:fs').mkdirSync('review-work')"
node ai-se.mjs candidate examples/closing/spec.json review-work
node ai-se.mjs inspect-skill review-work/ai-se-closing-acceptance
node ai-se.mjs revise examples/factory-improvement.json review-work
```

- [新規作成例](../examples/closing/README.md)は試験表の作成を目的とし、請求設定変更の権限を与えない。生成する候補と正解表は別ファイル。配布には正解表を含めない。
- [改善の入力例](../examples/factory-improvement.json)は原本の SHA-256、失敗した試験ID、観測、証跡、該当箇所、置換案を対応付ける。行ごとに一意な置換だけを扱い、配布対象と異なる資料がある場合は中止する。公開を取りやめる場合は生成物を隔離したままにし、配布先の旧版を維持する。

## 検査範囲

`inspect-skill` は AI-SE の名前とヘッダーを確認し、原本に対する説明の重複、専門役割の名前との衝突、参照欠落、未参照ファイルを調べる。通常の Markdown 相対リンクと単一行の参照定義に対応する。本文の SHA-256 が同じでも資料の変更は bundleHash に現れる。審査中のコードは起動しない。

対象は UTF-8 の SKILL.md、references の md、assets の md・csv・json・txt、scripts の mjs。合計8 MiBまで、配下のディレクトリとファイルを合わせて256項目まで。未対応形式やリンク、空ファイル、大小文字だけが異なる名前はエラー。各候補の静的検査に指摘があると終了値2で、候補は審査場所に残る。形式不備などは終了値1。指摘なしは終了値0で、承認は未取得のまま。

承認を省く指示、権限の追加、依存の取得、通信、子プロセス起動を示す代表的な表現をファイルと行番号で報告する。禁止文・引用・例示を誤検知する場合や、言い換えを見逃す場合がある。任意の Markdown、プログラムの動作、似た意味のスキルの競合を網羅しない。別担当が原文・同梱資料・権限と出力を点検する。

## 評価と採否

[試験割当](../skills/ai-se-skill-factory/references/commands.md)で候補、スキルなし、利用できる承認済みの前版を同じ条件で各3回試す。記入例の版・モデル等は実測条件に置き換える。評価者が正解表と試験順を保管し、実施者には依頼1件だけを渡す。実際の発動記録がない場合は score に推定値を投入しない。明示指定した出力の比較と自動発動の試験は分ける。

0.4.0 の score は候補の目標達成に加え、全条件の対照群と比較時の後退を確認する。前版がない場合、前版との比較は不能。時間・費用・トークン数の欠測は null。版名の空白、正規化後の比較版の重複、環境をまたぐ同じ比較区分での版混在や証跡の使い回しはエラー。

| 終了値 | 読み方 |
|---|---|
| 0 | readyForReview が true。検査した全条件で目標達成、スキルなしとの比較あり、観測された後退なし。提出された条件に限る |
| 2 | 目標未達、対照群不足、または後退あり。misses と comparisons の証跡IDで原因を確認 |
| 1 | 入力不正、試行不足、条件・正解表の版不一致など。採点不能 |

前版や対照群と比べた事例単位の品質・規約、前版との発動判定の悪化は平均で相殺しない。採点だけでは証跡の真正性、全6環境の網羅、実務への有効性は判断できない。対象の版・権限・実測・復旧方法を人間が確認するまで共有先を更新しない。

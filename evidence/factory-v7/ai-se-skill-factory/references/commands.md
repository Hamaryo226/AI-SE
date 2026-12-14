# AI-SE本体に候補生成と採点を依頼する

AI-SEのソースとNode.jsが利用できる場合の例。AI-SEのルートで `node ai-se.mjs --help` を確認し、対象版に該当機能がある場合に使う。候補は製品の検出範囲外で管理する。公開例は調整用であり、最終採点用の正解は別に保管する。

## 候補生成

```text
node ai-se.mjs candidate examples/candidate.json REVIEW_DIR
```

REVIEW_DIR は既に存在する審査用のディレクトリに置き換える。実案件は例のJSONを作業用に複製し、次を埋めて指定する。

| 項目 | 記入する内容 |
|---|---|
| name, description | 固有名、発動条件と責務 |
| inputs, steps | 必要な入力を1行と、具体的な手順を2件以上の文字列配列で記述 |
| stop, outputFormat, verify | 判断を人間に戻す条件、成果物の形式、独立して確認できる検査 |
| examples | id、prompt、expected を持つ重複のない配列。発動すべき例は true、近似した対象外例は false。双方を含める |

候補にはSKILL.mdが、隣には開発用ケースが生成される。生成が成功しても、既存スキルとの意味上の競合や権限の妥当性は独立して点検する。

## 配布原本から改善案を作る

```text
node ai-se.mjs revise examples/revision.json REVIEW_DIR
```

例では画面の表示幅だけを直す依頼で影響調査が誤発動した状況を模擬する。実測した結果ではない。実案件で使うときは次の情報を指定する。

1. name はAI-SE本体の skills フォルダー内のスキル名。baseHash はレビュー対象の SKILL.md のバイト列から求めたSHA-256（小文字16進数）。基準版が異なる場合は差分を確認し、変更案を見直す。
2. reason は改善理由、failures は再現した失敗の配列。各要素に examples と共通の id、観測結果 observed、秘匿済み証跡ID evidence を記録する。examples は候補生成と同形式で、誤発動を直す場合も必要時に発動する例を残す。
3. edits に原本中で一意になる1行内の文字列 before と置換先 after を並べる。変更できるのは説明と本文。同じ行の変更はまとめる。

REVIEW_DIR 内にスキル名に .revision を付けたフォルダーを新設する。同名があれば上書きせず停止する。中には変更後のスキルと元の同梱資料、差分 changes.diff、基準版・変更理由・失敗と資料ハッシュの記録 review.json、採点用の development.json が入る。原本や各製品への配置済みファイルは更新しない。基準ハッシュは本文ファイルだけを対象にするので、同梱資料の版も review.json で照合する。

## 正解表を渡さずに試験を割り当てる

```text
node ai-se.mjs prepare CASES.json examples/conditions.json REVIEW_DIR
node ai-se.mjs score CASES.json EVAL_DIR/private/plan.json EVAL_DIR/private/observations.json
```

CASES.json には調整用の development.json、または独立評価者が管理する同形式の正解表を指定する。conditions.json の例を複製し、OSと製品の版、モデル、権限、開始時点、各比較版を記入する。スキルなしと候補を必須とし、利用できる既存版がなければ previous は除く。

prepare が返した path を EVAL_DIR とする。実施担当に渡すのは prompts 内の対象ファイル1件だけ。評価担当が private の試験計画に沿って環境を切り替え、毎回別のセッションを使う。開発・実施担当の作業ディレクトリに正解表や試験計画を置かない。

各 run に一意な証跡ID、発動の有無、作業の成否、規約違反の有無を記録する。未実施を表す null を推量で埋めない。採点は終了値1で入力不備、2で候補の基準未達、0で候補の数値目標達成を表す。comparisons の regressed に前版より悪化した箇所がある場合は、両方の証跡を調べて採否を人間に戻す。合格が配布を自動承認することはない。

## 既存の観測記録を直接集計する

```text
node ai-se.mjs score CASES.json RUNS.json
```

- CASES.json は skill に対象スキル名、cases に examples と同形式の配列を指定する。候補生成時の development.json を調整用に使える。最終判定には独立して用意したケースを使う。
- 各観測行の skill は対象スキル名、caseHash は対象の cases 配列を JSON.stringify したUTF-8文字列のSHA-256（小文字16進数）。異なるスキルや正解表の集計を防ぐ。
- RUNS.json は観測記録の配列。各要素に id、trial（1〜3の整数）、variant（none・previous・candidate のいずれか）、triggered・passed・violation（真偽値）を入れる。各試行の一意な証跡IDを evidence に、条件を environment、model、permissions、start に、比較版を version に文字列で記録する。
- 各条件・比較版につき全ケースを3回ずつ実施する。測定できた場合だけ timeMs、tokens、cost を同じ単位の数値で追加する。未観測の発動や失敗を仮の値で補わない。比較条件を揃えられない場合は未検証の理由を別に記録する。

採点は入力された記録を集計する。実行の有無、証跡の真正性、成果物の合否は、別の担当者が原記録に遡って確認する。

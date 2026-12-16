# AI-SE 開発ハーネス v1

対象は新規開発と既存案件の改修。システム固有の会員番号や請求規則は含まない。Node.js 24 の標準機能で動作する。

## 1　導入と責任範囲

AI-SE のルートで実行する。../sample は既存の隔離案件に置き換える。最初のコマンドで配置先と変更予定を確認する。

```sh
node ai-se.mjs install ../sample --products=codex --preview
node ai-se.mjs install ../sample --products=codex --preview --apply
node ai-se.mjs doctor ../sample
node ai-se.mjs quality init ../sample --apply
```

- 既定の基盤は0.15.0。単一案件の install と update では、--preview によって同梱の0.16.42候補から15スキル、24役割、規約と基本Hookを取り込める。固定したZIP全体と対象ファイルのSHA-256を検査する。候補版の全CLI機能への切替ではない。
- 指定可能な製品は codex、claude、copilot。複数はカンマで指定する。共通のスキルを二重配置しない。13スキルと24役割の本文に工程別の指示を導入時に追加する。影響調査・スキル作成の評価用本文は保持する。導入後の管理ファイルの一致は doctor の filesMatch、検査機能の有無は harness で確認する。旧版の実測結果は引き継がない。
- 更新は install を update に置き換える。旧版への上書きは拒否する。復帰は `node ai-se.mjs rollback ../sample --apply`、解除は `node ai-se.mjs uninstall ../sample --apply`。案件の品質計画と証跡は管理者所有で、解除時も保存する。解除・旧版復帰後はHookによる品質検査がなくなる場合がある。
- 初期化は --apply がなければ予定だけを表示し、既存ファイルを置換しない。計画を完成させるまで書込みを保留する。調査のみなら初期化は不要。案件内からは `node .ai-se/runtime/harness.mjs preflight .` のようにも呼べる。

## 2　実装に入る前

開発責任者が .ai-se/quality.json を記入する。[備品貸出の記入例](../examples/quality.json) は計画だけで、実行結果を含まない。機密値は書かない。管理領域の直接編集をAIに許可せず、必要な条件と検査結果を担当者に共有する。

| 項目 | 内容 |
|---|---|
| project / revision | 案件IDと変更版。英数字で始め、英数字、点、下線、ハイフンを使用 |
| controls | 保護対象、信頼境界、認証・認可、入力検査、データ保護、依存管理、不変条件、取引境界、監査、復旧を個別に記述 |
| requirements | 要件IDと業務上の期待結果。全要件に受入試験が必要 |
| sources / tests | 案件ルートからの相対パス。ディレクトリ指定やワイルドカードは使用しない。変更する設定、テスト補助、移行ファイルも列挙 |
| coverage | 行98%、分岐95%、関数95%を初期値とする。実行後に都合よく閾値を下げず、事前に根拠と変更理由をレビューする |
| plan | 下表の全区分に一意な試験ID、対象要件ID、観測できる期待値を設定。重要な境界や失敗条件ごとに行を追加 |

| 区分 | 確認する条件 |
|---|---|
| unit | 型、空値、上下限の前後、端数、状態遷移 |
| integration | 実ストレージとの整合、取引単位、依存停止 |
| api | 契約、必須と余分な項目、エラー時の情報量 |
| e2e | 実画面から完了まで、戻る操作、再読込、遅延応答 |
| security | 認証失効、役割と操作の全組合せ、所属境界、出力処理、秘密の混入、依存差分 |
| concurrency | 同時更新、版違い、順序逆転、再実行と二重確定防止 |
| performance | データ量、並列度、継続時間、p95、エラー率、資源使用量 |
| recovery | 処理途中の中断、監査障害、再起動、バックアップからの照合 |
| accessibility | キーボード、フォーカス、拡大、読み上げ |
| migration | 初回構築や移行、明細照合、再開、切戻し |
| regression | 変更前の正常系と不具合再現、故障注入での検出確認 |
| acceptance | 要件別の成果、独立した正解との突合、残存リスク |

```sh
node ai-se.mjs quality preflight ../sample
```

試験区分、対策、要件対応、規約の競合を検査する。ファイルは実装前に存在しなくてもよい。未定義の操作や保護対象は既存のHookが先に拒否する。導入した追加Hookは編集・作成・パッチの対象を計画に限定し、移動元と移動先の両方を検査する。シェルは既存の許可リストを維持し、標準の読取等を除いて計画も検査する。コマンド内部の書込み範囲までは制限できない。Hookの有効化、信頼、タイムアウト、外部エディタや直接実行への対応はホスト側の権限、隔離環境、CIで別途管理する。

## 3　テストと判定

変更前の挙動を記録し、不具合を再現する試験を先に作る。実装後の期待値を同じ実装から作らない。実データや本番接続を含まない複製で検証する。計画外の依存取得、通信、公開操作は行わない。

### Node.js で直接実行する場合

```sh
node ai-se.mjs quality run ../sample
```

preflight の nodeCommand を人が確認し、既存の組織規約と下位規約で完全一致する許可がある場合だけ実行する。許可リストの自動追加はない。試験コードは任意の動作が可能なので、信頼する案件の隔離環境だけで実行する。組込みアダプタは英数字、点、下線、ハイフン、スラッシュの JS・MJS・CJS パス向け。各試験をトップレベルに置き、名前の先頭を試験IDと半角空白にする。入れ子のテストや別ランナーには外部結果形式を使う。

```js
test('T01 備品番号の長さ', () => {
  assert.equal(validCode('ABC12345'), true)
  assert.equal(validCode('ABC1234'), false)
  assert.equal(validCode('ABC123456'), false)
})
```

TAPの試験数、ID、終了状態、ソース別計測の有無、集計網羅率と実行前後の指紋を照合する。失敗、未計測、重複、欠落、追加、skip、todo、中断を拒否する。成功時の result に構造化した観測記録のSHA-256を記録する。再照合には下記の新規ディレクトリを指定する。生の実行ログは保存しない。

### 外部CIや別言語の結果を照合する場合

```sh
node ai-se.mjs quality snapshot ../sample
node ai-se.mjs quality verify ../sample ../report.json
```

CIで試験直前に snapshot の fingerprint を取得する。計画、申告済みのソースとテスト、規約4階層、導入済み実行モジュールのバイト列を反映する。列挙していないファイルは対象外。CI側で各試験の記録を機密除去してから SHA-256 を計算し、案件内の .ai-se/evidence/ に「小文字64桁のSHA-256.log」の名前で保存する。1ファイルは32MiB以内。複数試験が同一のログを参照してもよい。結果形式の抜粋を示す。

```json
{
  "fingerprint": "実行直前の指紋",
  "environment": "対象OSとランナーの版",
  "coverage": {"lines": 99, "branches": 97, "functions": 99},
  "results": [{"id": "T01", "status": "pass", "evidence": "実際のログのSHA-256"}]
}
```

実際には全試験を1行ずつ登録する。verify は証跡ファイルの存在とハッシュを照合する。外部の集計値、ログの真偽、実行者の身元やテスト内容の十分性は自動証明しない。信頼したCIの実行記録と独立した確認が必要。旧結果は読取専用の照合に限り readyForReview は false。終了コード0は処理終了を表す。accepted は常に false。未実施を成功とせず、欠けた条件を解消するまで提供判断を保留する。

### 観測記録 v3 と変更前の再検査

```sh
node ai-se.mjs quality scope ../sample src/lending.mjs test/lending.test.mjs
node ai-se.mjs quality run ../sample ../proof-001
node ai-se.mjs quality verify ../sample ../proof-001/report.json
```

scope は案件相対の計画上のパスを列挙する。移動は両端を指定する。ホストのイベント解釈やツール禁止は基本Hookが別途検査する。計画・組織規約は管理者が保護し、変更後は再検査する。任意の .ai-se/coverage-floor.json は coverage と同じ3キーで、設定時のみ計画の下限になる。preflight の thresholds は初期値 defaults、組織下限 floor、計画 plan を分離する。試験後の coverage が実測または外部申告値。下限ファイルを削除できる人や過去の全入力を復元できる人への強制力はない。

run は出力先省略時に保存しない。指定時は実在する親の下に新規ディレクトリを作り、観測記録と最後に目録を排他作成する。中断時は別名で再試行する。案件情報、条件、根拠、ID、数値、環境にも秘密を入れない。試験自身の書込みや環境変数へのアクセスは隔離環境側の責任となる。

計画の各試験行に任意の measurement を追加する。condition は事前条件、basis は独立した仕様の参照、kind は合成 synthetic または実測 measured、oracle は試験前に固定する期待値。例は判定器の合成試験用。

```json
{"condition":"二つの申請を同時に送る","basis":"SPEC-F01-6","kind":"synthetic","oracle":{"attempts":2,"successes":1,"commits":1}}
```

Node の試験内で次の形式を一行だけ出す。変数には実行結果を渡す。期待値をコピーしない。直前のTAP成功IDと照合する。

```js
t.diagnostic('AISE '+JSON.stringify({id:'T06',observed:{attempts,successes,commits},capture:{kind:'synthetic'}}))
```

| level | oracle と observed の必須キー |
|---|---|
| unit | checks, mismatches |
| integration | entries, audits |
| api | status (100–599) |
| e2e | device, engine, reloadConfirmed (真偽) |
| security | hidden, denied (真偽) |
| concurrency | attempts (2以上), successes, commits |
| performance | size, requests, parallel, durationMs (下限), p95Ms と failureRate (上限、率は0–1) |
| recovery | checkpoint (write/audit/commit/restart), restored (匿名明細番号の配列、順序も照合) |
| accessibility | device, engine, keyboard, focus (後二者は真偽) |
| migration | compared, mismatches |
| regression | replays, added |
| acceptance | completed, duplicateRejected (真偽) |

件数は非負整数、試行数・規模・並列度・時間は正。device は desktop/mobile/tablet、engine は webkit/chromium/gecko/native。上下限以外は完全一致。環境詳細、復元明細の意味や用途に合わない尺度は独立レビューに残し、未測定を埋めない。既存の記入例には measurement がなく全行保留になる。

#### 目録と再照合

run の reportHash は report.json の SHA-256。実行時に信頼できる別の場所に控える。配布元 CLI と導入済みの実行器で同じオプションが使える。

```sh
node ai-se.mjs quality verify ../sample ../proof-001/report.json "$REPORT_SHA256"
node ai-se.mjs quality gate ../sample ../proof-001/report.json "$REPORT_SHA256"
```

最後の指紋は省略可能。指定時は目録の生バイトを検算する。verify の終了コード0は照合処理成功を示す。自動処理では gate を使う。審査保留・証跡不正で非ゼロになる。既存の v1 ログと v2 報告は読取互換を維持し、集計だけの証拠は審査保留にする。

外部生成時は次のキーを持つ UTF-8 JSON (8 MiB以内) を作る。

- format は ai-se/observations/v3、origin は reported、context は snapshot.context (キー順も維持)、environment は環境とランナー版の文字列、coverage は計測した集計値。
- execution は id (小文字UUID)、started と finished (Unixミリ秒)、files (計測した全ソースのパス配列)、commandHash (コマンド文字列の SHA-256)。個人情報や秘密をコマンドに含めない。Node 直接実行時は許可されたコマンドと照合し、前後のファイル識別子・変更時刻も比較する。ホスト全体の途中変更を監視する機能はない。
- records は全試験の {id,status:"pass",observed,capture} 配列。未測定は observed と capture を null にする。外部のスキップや失敗を pass に変えない。ひとつの証跡内の全行についてID、件数、状態を照合する。v2 は execution と capture がない。
- ファイル名は内容の SHA-256 小文字64桁に .json を付ける。同じ場所に format、origin、evidence (そのハッシュ) だけを持つ report.json を置く。Node 直接実行は adapter=node、再照合は replay。再照合時の origin=node も自己申告である。発行者の認証は別途必要。

#### 計画と実行時の区別

実行時の capture は合成なら {"kind":"synthetic"}。実測なら kind が measured、sensor が次表の値、samples が実行から得た匿名配列。Node では同じ試験の t.diagnostic に observed と一緒に入れる。計画から試料を作らない。表の角括弧は配列を示す。自由文のログや顧客番号は入れない。

| level | sensor | samples |
|---|---|---|
| unit | assertions | 検査ごとの一致真偽 |
| integration | readback | [明細の匿名連番配列, 監査の匿名連番配列] |
| api | response | [HTTP状態番号] |
| e2e | ui | [OS, OS主版, エンジン主版, 再読込確認真偽] |
| security | access | [非表示真偽, 拒否真偽] |
| concurrency | transactions | 試行ごとの [成功真偽, 確定真偽] |
| performance | timings | 要求ごとの [所要ms, 成功真偽]。昇順の ceil(0.95×件数) 番目をp95とし失敗率を再計算 |
| recovery | restore | [中断点, 復元明細の匿名番号1, …] |
| accessibility | assistive | [OS, OS主版, エンジン主版, キーボード真偽, フォーカス真偽] |
| migration | comparison | 明細ごとの一致真偽 |
| regression | replay | [初期件数, 各再送後の件数…] |
| acceptance | workflow | [完了真偽, 二重操作拒否真偽] |

OS は macos、ios、windows、android、linux。主版は正整数。試料配列は最大10万要素、復元明細は最大1,024件。測定器が扱えない規模・業務条件を黙って間引かず保留する。

gaps は要件ごとの計画漏れ、counts は判定別の件数、passed はランナー成功件数。区分・条件・根拠・試料が同一の実測行は duplicates に列挙し、人の確認まで保留する。共有ログ自体は許可する。重複候補がなく全要件に12区分がそろい、table の verdict が全行 measured のときのみ readyForReview が true。合成 synthetic、未測定 unmeasured、試料不足 unsubstantiated、不一致 mismatch は保留。試料の形式不正や集計との矛盾はエラー。計画の plannedKind と実行の kind のいずれかが synthetic なら実測に昇格しない。独立した正解、試料の真正性、試験の意味や改名、網羅すべき条件は人が確認する。accepted は常に false。

## 4　ハーネス本体の再検証

```sh
node --test test/harness.test.mjs
node tools/package-harness.mjs AI-SE-harness-v1-preview.zip
```

再梱包では試験名一覧から件数・順序の指紋を再計算し、各回の失敗、取消、スキップ、TODOが0であることを確認する。パッケージ作成は配布一覧だけを一時領域へ複製し、全回帰を3回実行する。結果の対応とZIP再読込を確認し、新しいファイルにだけ書き出す。既存の配布版・受入台帳・案件設定は更新しない。

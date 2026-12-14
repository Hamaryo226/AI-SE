# 依存パッケージのオフライン照合

[A05](acceptance.md) のうち、導入前の一覧照合と隔離キャッシュの内容確認を試す。**一致しても導入は未承認**。CLI はパッケージの取得、インストール、スクリプト実行、ビルド、署名を行わない。Node.js 24 の標準機能だけで動作する。

## 合成例の再現

リポジトリのルートから実行する。3行目は欠落時の試験。ロックを生成するための取得も行わない。

```sh
node ai-se.mjs dependencies examples/dependencies/npm examples/dependencies/catalog.json
node ai-se.mjs dependencies examples/dependencies/npm examples/dependencies/catalog.json examples/dependencies/maven.json
node ai-se.mjs dependencies lab/modern examples/dependencies/catalog.json
node --test test/dependencies.test.mjs test/cache.test.mjs
```

| 入力 | 期待結果 |
|---|---|
| npm | 直接の `@demo/format@1.0.0`、推移の `digits@2.1.0` が一致。終了値 0 |
| Maven 解決済み一覧 | 直接の `test.demo:core@1.0.0`、推移の `test.demo:util@1.1.0` が一致。終了値 0 |
| [実証用 Vue](../lab/BUILD.md) | 現状は `lock-missing`。申請案なし、終了値 2 |

いずれも `installationApproved` は false。上の2例は架空のパッケージ、ハッシュとミラーを使う。Maven の例も同じ検証ディレクトリの規約を使う。

## 入力と判定範囲

- `DIR` には [組織の許可例](../examples/dependencies/npm/.ai-se/policies/organization.json) と同様に、版付き ID を `.ai-se/policies/organization.json` の `packages` に置く。下位の規約による絞り込みを適用する。空の許可リスト、許可外の ID、パッケージ規約の競合は保留する。
- [組織カタログ](../examples/dependencies/catalog.json) は審査済みの案件識別子と成果物一覧を保持する。ID ごとに HTTPS 取得先の完全一致、SHA-512 の SRI 形式と値、単一のライセンス識別子、必要な子の版付き ID 集合 `requires` を検査する。資格情報、クエリ、フラグメント入りの URL は不可。ID は npm の `name@版` または Maven の `group:artifact@版`。この試作で扱う固定版は数字3組の `x.y.z` に限る。
- npm では [package.json](../examples/dependencies/npm/package.json) と [package-lock.json 版3](../examples/dependencies/npm/package-lock.json) のルート宣言を照合する。通常、開発、任意、peer の直接依存は固定版を要求する。推移依存の宣言は固定版、`^x.y.z`、`~x.y.z` に対応する。階層を近い順にたどり、ロック上の固定版と照合する。任意・peer も省略を認めず、解決先の欠落、到達不能な項目、別名、リンク、ワークスペース、上書き指定、同梱指定、未対応の版指定は保留する。ルートの導入時スクリプト、子の `hasInstallScript` 等が見つかった場合も保留する。表示の false は入力に該当記載がなかった場合を含む。
- 第3引数の [Maven 一覧](../examples/dependencies/maven.json) を渡すと、そのファイルの `direct` と `packages` だけを依存情報として使う。導入スクリプト項目は null。POM の解析や依存解決は行わない。親、プラグイン、プロファイル、OS 別配布物を含む一覧の網羅性は別途確認する。
- 入力は管理下のローカルファイルを使用する。カタログ、宣言、ロック、解決一覧は各32 MiB以内の UTF-8 JSON。カタログと規約の真正性は CLI で保証しない。運用では管理者が保護した原本と照合する。案件 ID とカタログのパッケージ ID は出力対象のため、機密を含めない。

## 隔離キャッシュの照合

`node ai-se.mjs verify-cache DIR CATALOG.json CACHE_DIR [MAVEN-RESOLVED.json]` は依存一覧の照合に成功した後、指定ディレクトリの実体を読み取り専用で検査する。ここでは [npm の例](../examples/dependencies/cache/npm) と [Maven の例](../examples/dependencies/cache/maven) に合成テキストを2件ずつ置いた。実際のパッケージや実行コードは含まない。npm や Maven が管理する通常のキャッシュはこの方式の対象外。

```sh
node ai-se.mjs verify-cache examples/dependencies/npm examples/dependencies/catalog.json examples/dependencies/cache/npm
node ai-se.mjs verify-cache examples/dependencies/npm examples/dependencies/catalog.json examples/dependencies/cache/maven examples/dependencies/maven.json
```

期待値は両方とも `matched` が true、必要数 `expected` と一致数 `verified` が2、終了値 0。依存一覧の検査で停止した場合は両数値が0となる。カタログ全体のうち、今回の申請に含まれる重複を除いた版付き ID が対象。各 ID の UTF-8 列の SHA-256 を小文字の16進数にし、末尾に `.txt` を付けたファイルを直下に1件ずつ用意する。合成例の内容は `synthetic-` に ID を続けた文字列で、末尾の改行はない。実際のファイルのバイト列から SHA-512 を計算し、同じ版のカタログにある `integrity` と照合する。

各ファイルは32 MiB以内の通常ファイルに限る。隠しファイルやサブディレクトリを含む余分な項目、キャッシュ自体や対象ファイルのシンボリックリンク、対象ファイルのハードリンクは保留する。読み取り中の変更を検知した場合も保留する。管理者が保護し、同時更新のないローカルディレクトリを使用する。検査後の差し替えを防ぐには実行環境側で書込権限を制限する。

## 差異の確認と申請

`matched: false` なら終了値 2。取得・導入を止め、`findings` の `index` でロックのルート以外の項目、または Maven 一覧を先頭から1番として確認する。0 は入力全体かルート。カタログ未登録 ID は null。取得先やスクリプト本文、入力エラーの原文は表示しない。

| 主なコード | 確認する内容 |
|---|---|
| `root-mismatch`、`direct-not-pinned`、`version-mismatch` | 宣言と解決版、依存区分、固定版 |
| `dependency-missing`、`requires-mismatch`、`unreachable` | 直接・推移依存の不足、組織が審査した依存先との差異、余分な項目 |
| `policy-denied`、`policy-conflict`、`not-in-catalog` | 組織の審査状況と案件の許可範囲 |
| `source-mismatch`、`integrity-mismatch`、`license-mismatch` | 取得経路、ハッシュ、ライセンス |
| `root-install-script`、`install-script`、`unsupported-project-file` | 自動実行、追加取得、別のロックやネイティブビルドの可能性 |
| `cache-missing`、`cache-extra`、`cache-link` | 保管場所・実体の欠落、余分な項目、リンク |
| `cache-integrity-mismatch`、`cache-invalid`、`cache-changed` | 内容の差し替え、ファイル形式や読取の問題、検査中の変更 |

一致時だけ `request` に [承認照合](operations.md) 用の申請案を表示する。最初の直接依存を代表の `target` とし、全 ID を `dependencies` に収録する。`revision` は検査形式、`scope`、入力ファイルと適用規約の SHA-256 から算出する。対象はローカルにある一式のオフライン導入に限る。用途、供給元、ライセンス原文、取得経路、推移依存、代替案を添えて人間に提示し、変更時は再照合・再申請する。合成例の用途は表示用数字の整形と共通処理、供給元は架空の demo 組織、代替案は標準機能だけでの実装とする。

### 未署名の申請ファイルを作る

`node ai-se.mjs request dependencies DIR CATALOG.json NEW.json [MAVEN-RESOLVED.json]` は一覧を再検査し、一致時に申請原文だけを新規作成する。保存先にはキャッシュ外の未使用のファイル名を指定する。既存ファイルは上書きしない。

```sh
node ai-se.mjs request dependencies examples/dependencies/npm examples/dependencies/catalog.json npm-request.json
node ai-se.mjs request dependencies examples/dependencies/npm examples/dependencies/catalog.json maven-request.json examples/dependencies/maven.json
```

`request dependencies` 自体はキャッシュを検査しない。申請を回す前に、出力の `fingerprint` と対応する `verify-cache` の `requestFingerprint` が一致することを確認する。両者は申請ファイルの SHA-256。実体の照合に失敗したときは後者が null になる。差異・欠落・未確認があれば導入を保留し、新規取得が必要な場合は別途その範囲を申請する。

承認の `check` は申請原文と署名等を確認する。実行直前に保護された環境で `verify-cache` を再実行し、承認された申請の指紋と照合する。実パッケージの検査、スクリプトの実在や挙動、ビルド時の自動取得の阻止、社内プロキシと通信制御の実効性は別試験とする。

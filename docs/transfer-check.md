# A05　送信前に原文と経路を照合する

[承認の基本手順](operations.md) ｜ [検査コード](../src/transfer-check.mjs) ｜ [試行記録](../evidence/transfer-check.json)

送信の申請と照合だけを行う。`sent` は常に false。実際の通信、経路の強制、署名の発行、本文の自動分類は行わない。合成試験は `node tools/transfer-check.mjs` で実行できる。メモリ内で受け取ったデータのハッシュが原文と一致することを調べ、試行記録には結果と件数を残す。

## 管理側の事前準備

1. 組織規約の `destinations` と `classes` に許可範囲を定める。顧客、案件、スプリントの適用後の規約と実パスを `node ai-se.mjs identity DIR` で確認する。
2. 内容を確認した管理担当が、送信できるファイルのSHA-256、区分、宛先の完全なURL、経由するプロキシをひと組ずつ経路表に登録する。同じ本文に異なる区分を付けたり、同じ本文と宛先に複数の経路を登録したりすると停止する。申請者の自己申告だけで区分を変更しない。
3. 作業領域の外側に読み取り専用の経路表と承認者一覧を置く。管理下の実行環境で `AI_SE_ROUTES` と `AI_SE_APPROVERS` に絶対パス、`AI_SE_PROXY` に利用予定のプロキシのHTTPSオリジンを指定する。利用者が自由に変更できる環境変数だけでは管理者の指定を証明できない。

以下は経路表の構造例。山括弧の値は管理側が確認した値に差し替える。例のドメインは架空である。

```json
{
  "format":"ai-se/routes/v1",
  "root":"<identity の root>",
  "project":"test-only",
  "policyHash":"<identity の policyHash>",
  "routes":[{
    "target":"https://sink.invalid/review",
    "proxy":"https://relay.invalid:8443",
    "classification":"synthetic",
    "sha256":"<本文の SHA-256 小文字16進64桁>"
  }]
}
```

## 申請から照合まで

同じ案件の INTENT.json の例を示す。本文は案件ルートからの相対パスで指定する。初版は各要素が英数字で始まり、英数字・ドット・ハイフン・下線で構成されたパスに限定する。リンク、空の本文、32 MiBを超える本文は対象外。宛先は小文字ホストのHTTPSと単純なパスを使う。資格情報、クエリ、フラグメント、転送先の変更、任意ヘッダーは扱わない。

```json
{"project":"test-only","file":"data.txt","classification":"synthetic","target":"https://sink.invalid/review"}
```

```sh
node ai-se.mjs request transfer DIR INTENT.json NEW.json
node ai-se.mjs transfer-check DIR INTENT.json NEW.json RECEIPT.json PUBLIC.pem
```

1行目は条件を満たす場合だけ未署名の申請書を新規作成する。既存ファイルには上書きしない。申請には宛先、区分、操作、経路、バイト数、本文の指紋が含まれるため、保存先と閲覧権限を管理する。版の指紋には経路表の原文、実効規約、案件、入力の相対パスも含める。経路表の改行や順序の変更でも再申請が必要になる。

承認担当が本文・区分・経路と申請原文を確認し、独立した手段で署名した後に2行目を使う。`send` 権限を持つ承認者の有効な署名と入力を2回照合する。終了値0の `verified` は照合時点での一致を示す。不一致は `deny`、経路や署名の不足は `hold` 等でいずれも終了値2。引数や新規保存のエラーは終了値1。申請時は出力の `written` も確認する。

## 残る確認

実プロキシの通過、リダイレクト禁止、ネットワーク上の直接通信禁止、個人情報の適切な分類、監査ログの保管、実行時の再利用禁止、他の書き込みとの競合防止は管理側で確認する。実行者の管理外にあるファイルや変更可能な環境を信頼しない。汎用の `check` 単独では経路や本文との照合は完了しない。

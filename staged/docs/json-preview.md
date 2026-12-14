# JSON の完全置換を保存前に確認する

信頼できるローカルの作業場所で、既存ファイル1件に対する変更案を読み取り専用で検査する。Node.js 24 で展開先の直下から実行する。

```sh
node ai-se.mjs json-preview PRODUCT DIR BEFORE_SHA256 EVENT.json
```

作業前に、対象の名前と原本の SHA-256 を変更要求とは別に記録する。`BEFORE_SHA256` にはその小文字の16進64桁を指定する。空白や末尾の改行も原本の指紋に含まれる。指紋が合わないときは変更履歴と対象を確認し、現在の値への差し替えだけで済ませない。

## 例

`DIR` を `work`、原本 `work/source.json` を末尾の改行がない2バイトの `[]` とする。`{}` への置換を調べるには、次のいずれか1行を `event.json` に保存する。上から順に `claude`、`copilot`、`codex` 用。

```jsonl
{"tool_name":"Write","tool_input":{"file_path":"source.json","content":"{}"}}
{"toolName":"replace_string_in_file","toolArgs":"{\"filePath\":\"source.json\",\"oldString\":\"[]\",\"newString\":\"{}\"}"}
{"tool_name":"apply_patch","tool_input":{"input":"*** Begin Patch\n*** Update File: source.json\n@@\n-[]\n+{}\n*** End Patch"}}
```

1行目を使う場合は次のように実行する。

```sh
node ai-se.mjs json-preview claude work 4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945 event.json
```

| 終了値 | 意味 |
|---|---|
| 0 | `status: review` で人の確認待ち。原本・変更要求ファイル・候補のバイト列の SHA-256 を順に `beforeHash`、`eventHash`、`candidateHash` に返す。 |
| 2 | `status: hold` で保留。既存規約の拒否、対象外の操作、原本との不一致、候補の構文不備など。候補の指紋は `null`。 |
| 1 | 引数、作業場所、指紋の書式、変更要求ファイルの読取や JSON 解析に問題がある。標準エラーに固定の案内を出す。 |

結果の `pre` は補助検査を含む判定。確認待ちと保留はどちらも `executionAllowed: false`。人の承認や実製品の操作は行わず、原本も変更しない。

## 対象と制約

- `DIR` 直下で、拡張子を除いた名前が半角英数字・ハイフン・下線の1〜100文字、拡張子が大文字小文字を問わず `.json` の既存ファイルに限る。原本・候補は各512 KiB以下、変更要求ファイルは4 MiB以下。原本と変更要求ファイルはリンクでない通常ファイルを使う。
- 例の項目だけを受け付ける。`claude` は全文書込み、`copilot` は全文置換、`codex` は例と同じ LF 区切りの6行で末尾改行のない単一差分に限る。旧文がある後者2形式では、空でない旧文が原本の全バイトと一致する必要がある。
- [既存の事前判定](../src/hook.mjs)が中立の場合だけ原本を照合する。候補の JSON 構文と同一オブジェクト内の重複キーを検査し、変更要求ファイルと原本を再読する。原本の構文や候補の業務上の正しさ、記録した指紋の出所は保証しない。
- このコマンドは任意で、Hook に組み込んでいない。実製品の差分適用や改行変換、並行変更の排他、検査を通らない操作の阻止は未検証。保存する場合は別途、実行権限と直前の原本を確認し、保存後の指紋と候補を照合する。

[合成試験](../test/json-preview.test.mjs)は `node --test test/json-preview.test.mjs` で実行できる。

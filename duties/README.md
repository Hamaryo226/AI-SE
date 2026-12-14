# AI-SE v0.16.34　役割別の分担照合

[入力仕様と操作一覧](interface.md) ｜ [判定記録](results.json) ｜ [引き継ぎ資料の使い方](../summit/relay/README.md)

**分担を決めた時点で、誰がどの項目を変更する予定か確認する。** 統合検証版 v0.16.29 と併用する読み取り専用の追加コマンド。確認する内容は、役割に許された操作、対象の所有者、独立確認の兼任、分担表の版、引き継ぎ草案の差し替え。実作業の許可、依頼の送付、アカウント本人の確認は行わない。自動起動するHookや配布済みスキルは変更していない。

## 試す

ZIPの指紋を確認し、空のフォルダーに展開する。展開先直下で既存の Node.js 24 を使う。すべて架空の例で、追加の導入や製品起動は不要。

1. 分担案の3行目は、業務アナリストが自分の担当資料を参照する。終了値0で consistent になる。

```sh
node duties/cli.mjs check summit/examples/story summit/examples/story/history.json summit/relay/examples/checkpoint.json 9e03eb86a21deb7a9e0e1acf1af2b06c7299b2d384a2a0c03f940f341abbccdc duties/examples/spec.json duties/examples/read.json be9412417e6ddeeb90acf1cdf4617053826e9e4c0431ad9cf29539629859a735
```

2. 同じ対象の分担を実装に変えた[変更例](examples/change.json)を使う。変更例自身の指紋が一致しても、役割に許されない操作なので終了値2で hold になる。最初のコマンドを再実行すると一致に戻る。

```sh
node duties/cli.mjs check summit/examples/story summit/examples/story/history.json summit/relay/examples/checkpoint.json 9e03eb86a21deb7a9e0e1acf1af2b06c7299b2d384a2a0c03f940f341abbccdc duties/examples/spec.json duties/examples/change.json dea18156bfe68c4194ecab80156e5a9a1cc9957881b58c242c87d35bc439d3f6
```

3. 既存の引き継ぎ例で、送付元2役割と草案3通を元計画に照らす。終了値0でも未確認事項2件が残り、草案の文意の検証は未実施。

```sh
node duties/cli.mjs preflight summit/examples/story summit/examples/story/history.json summit/relay/examples/checkpoint.json 9e03eb86a21deb7a9e0e1acf1af2b06c7299b2d384a2a0c03f940f341abbccdc summit/relay/examples/spec.json duties/examples/paired.json 9b4a71df2f3b67b96b8023c06f5d7e8b6e9799cb00f03f5fc123fb1893f25153 summit/relay/examples/observed 40c1efb996697126fcf028e80f15588550f4a9d9dd9775ffdce4ecec0e5d8e49
```

## 結果の扱い

- **0 consistent**　宣言された分担が検査条件と一致。証跡・未完事項・実施権限を人間が確認する。すべての戻り値で executionAllowed は false。
- **2 hold**　分担の行番号と指摘コードを確認する。操作範囲外なら役割を見直す。変更予定者と独立確認者が同じ場合は別担当を割り当てる。草案差し替えの場合は両案を保全して確認する。
- **1 invalid**　入力・履歴・担当・指紋・形式の不一致。元の資料と照合する。検査対象から指紋を取り直すだけでは、誰がどの版を確認したかは分からない。

各役割の権限節を13操作に対応付けた検証用の一覧を用いる。対象と担当は仮IDで結び付ける。計画にない行為、自由記述に含まれる指示、実際の作業場所・アクセス権、別IDを使う同一人物までは判断できない。業務上の承認や本人確認は引き続き必要。試験で用いた語彙は全案件の標準として採用していない。

## 試験と限界

[役割別の照合](matrix.test.mjs)は24役割×13操作×所有者2条件の624通り。本人所有は45一致、他者所有は39一致、残り540は保留。ほかに禁止操作、欠落、重複、資料差し替え、文字列の扱い、1万行の末尾までを検査した。独立レビューで文書変更予定者とQAの兼任を見落とす事例を再現し、[再発防止試験](paired.test.mjs)を追加した。履歴上の変更担当者に加え、分担案で初めて変更者となる担当も確認する。

統合版の ROLE-029 は未検証のまま。追加コマンドでの試験を統合版の合格に加算していない。配布先への反映には別途人間の判断が必要。

```sh
node duties/run.mjs check
node duties/run.mjs pack again.zip
```

[検証処理](run.mjs)は同梱の統合版の全ファイルを固定した指紋と照合し、一時領域で追加コマンドの試験を3回行う。実行記録は保存したJSONと照合する。pack の出力先は未作成の名前を指定する。統合版本体の回帰試験は node summit/tools/verify.mjs --check で別に再現できる。

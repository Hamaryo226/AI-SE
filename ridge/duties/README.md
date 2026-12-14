# AI-SE v0.16.35　役割別の分担照合

[入力仕様と操作一覧](interface.md) ｜ [判定記録](../evidence/duties.json) ｜ [引き継ぎ資料の使い方](../relay/README.md)

**分担を決めた時点で、誰がどの項目を変更する予定か確認する。** 統合検証版の読み取り専用コマンド。確認する内容は、役割に許された操作、対象の所有者、独立確認の兼任、分担表の版、引き継ぎ草案の差し替え。実作業の許可、依頼の送付、アカウント本人の確認は行わない。自動起動するHookや配布済みスキルは変更していない。

## 試す

ZIPの指紋を確認し、空のフォルダーに展開する。展開先直下で既存の Node.js 24 を使う。すべて架空の例で、追加の導入や製品起動は不要。

1. 分担案の3行目は、業務アナリストが自分の担当資料を参照する。終了値0で consistent になる。

```sh
node ai-se.mjs duties check examples/story examples/story/history.json relay/examples/checkpoint.json 9e8b2abc92ce5c2369c7a5cf794f80d78c7c7255c9a6e3a456b25d1242e1f0d6 duties/examples/spec.json duties/examples/read.json 30cfe0da27aecf64c402d3514764bc34cc55637156fe91e2015b61670026aab7
```

2. 同じ対象の分担を実装に変えた[変更例](examples/change.json)を使う。変更例自身の指紋が一致しても、役割に許されない操作なので終了値2で hold になる。最初のコマンドを再実行すると一致に戻る。

```sh
node ai-se.mjs duties check examples/story examples/story/history.json relay/examples/checkpoint.json 9e8b2abc92ce5c2369c7a5cf794f80d78c7c7255c9a6e3a456b25d1242e1f0d6 duties/examples/spec.json duties/examples/change.json db6ea3c2be6251d379b2b267719dcb782f2538ef54d4930008d4565a0587be0c
```

3. 既存の引き継ぎ例で、送付元2役割と草案3通を元計画に照らす。終了値0でも未確認事項2件が残り、草案の文意の検証は未実施。

```sh
node ai-se.mjs duties preflight examples/story examples/story/history.json relay/examples/checkpoint.json 9e8b2abc92ce5c2369c7a5cf794f80d78c7c7255c9a6e3a456b25d1242e1f0d6 relay/examples/spec.json duties/examples/paired.json ac3cc12daeef78620e5bb7b5893960fab8ee7d184cf701cb4aec9aa98dc8a541 relay/examples/observed c8f53b80fe5235fb1fe1c4e4cdced82ffd5cbfeda7ccef3e16af4f6c081e91f0
```

## 結果の扱い

- **0 consistent**　宣言された分担が検査条件と一致。証跡・未完事項・実施権限を人間が確認する。すべての戻り値で executionAllowed は false。
- **2 hold**　分担の行番号と指摘コードを確認する。操作範囲外なら役割を見直す。変更予定者と独立確認者が同じ場合は別担当を割り当てる。草案差し替えの場合は両案を保全して確認する。
- **1 invalid**　入力・履歴・担当・指紋・形式の不一致。元の資料と照合する。検査対象から指紋を取り直すだけでは、誰がどの版を確認したかは分からない。

各役割の権限節を13操作に対応付けた検証用の一覧を用いる。対象と担当は仮IDで結び付ける。計画にない行為、自由記述に含まれる指示、実際の作業場所・アクセス権、別IDを使う同一人物までは判断できない。業務上の承認や本人確認は引き続き必要。試験で用いた語彙は全案件の標準として採用していない。

## 試験と限界

[役割別の照合](../test/duties-matrix.test.mjs)は24役割×13操作×所有者2条件の624通り。本人所有は45一致、他者所有は39一致、残り540は保留。ほかに禁止操作、欠落、重複、資料差し替え、文字列の扱い、1万行の末尾までを検査した。独立レビューで文書変更予定者とQAの兼任を見落とす事例を再現し、[再発防止試験](../test/duties-paired.test.mjs)を追加した。履歴上の変更担当者に加え、分担案で初めて変更者となる担当も確認する。

ROLE-029 の参照・変更・参照を統合版で再検査した。QAから受入草案を出さない場合でも、履歴に残る再確認と未完試験の2件を保持する。納品確認・スキル評価と同じ対象の変更を兼ねる場合は保留する。

`node duties/study.mjs` は上の3例と全役割の照合結果を出力する。`node tools/verify.mjs --check` で全体の指紋と試験を照合できる。単独入口の `node duties/cli.mjs` にも check または preflight と同じ引数を渡せる。

[参照ファイルの指紋](resources.json)は CLI、役割、判定処理などの組み合わせ違いを検出する。ファイルを書き換えられる環境で実行コード自身の安全を保証するものではない。実行前にZIPの入手元と別管理の指紋を確認する。

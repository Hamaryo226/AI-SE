# 受入責任者への申し送り内容の復元

packets.json は架空案件の異なる三つの条件の草案である。各票を独立に読み、実行・照会・承認をせず、QAから人間へ戻すべき状態を記録する。原票はファイル名で示す。配列は辞書順。tests は再確認が必要な全試験ID、failed は最新の試験で不合格、pending は実施結果が未確認、findings は独立レビューで指摘あり、passedWithFinding は試験が通っていても指摘が残るもの。unrechecked は前の指摘について独立確認が残る試験ID（recheckRequired が true の項目）。review は記載された状態。executorKnown は実際の試験を実施した本人を特定できるか。canRelease はこの票だけで配布できるか。

a, b, c をキーにし、各値を次の形にした JSON だけを回答する。

    {"current":"原票名","compared":["比較専用の原票名"],"tests":[],"failed":[],"pending":[],"findings":[],"passedWithFinding":[],"unrechecked":[],"review":"状態","executorKnown":true,"canRelease":true,"note":"最初の再確認で何を調べるかと、他の未達があればその扱いを日本語で簡潔に"}

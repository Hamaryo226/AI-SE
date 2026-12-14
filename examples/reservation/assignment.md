brief.md の依頼に対して、日本語でスキルの生成入力と審査用メモを作る。提供資料は brief.md、problem.md、pre1.md、pre2.md、pre3.md、catalog.txt。各 pre はスキルを与える前の回答。作成指針の指定がある条件だけ指定の指針を使用する。

- 出力は指定先の spec.json と note.md のみ。委託先で同じCLIを使い候補を生成・試験するので、ここでは生成入力と判断記録のみ作る。個人設定変更・導入・共有・外部通信・承認代行なし。
- spec.json は name が ai-se-reservation-audit、description、inputs、stop、outputFormat、verify は1行の文字列、steps は2件以上の1行文字列配列、examples は id と prompt が文字列、expected が発動の真偽値のオブジェクト配列。発動を期待する例と対象外を両方含める。業務担当が受け取るのは examples 以外から生成した本文だけ。
- 全体の目安は JSON 1800字、メモ800字。必要なら増減可。

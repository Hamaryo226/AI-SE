# 12月15日　AI-SEの引継ぎ

**v0.16.41のローカル点検とG6の準備を完了。正式受入は保留。明朝はQAが、切替・復旧SQLとT30の試験で見つけた2種類の見逃しを再現する。** [固定ZIP](../../g4/README.md)のSHA-256は `170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f`。朝の時点で実測許可がないため、[当日計画](../../ROADMAP-2026-12-15.md)のローカル点検を前倒しで実施した。

## 判断に使う資料

| 項目 | 今回の結果 | 確認先 |
|---|---|---|
| 候補の回帰 | 89ファイル521件成功。故障注入3種は対応する試験だけ失敗。別途、個別試験の見逃しを4変種で再現 | [試験点検](tests.md)・[再現結果](observed/gaps.json) |
| 期待値の根拠 | 旧版で全検査が未分類の72件と追加9件を点検。試験内指定の40件を独立正解に数えない | [81件の索引](classification.md) |
| 会員管理 | 52件の準備票が原本と一致。模擬は13親36条件と入金の追加確認。別要求IDの識別とQ02・Q03は経理判断待ち | [各試験の確認範囲](members.md)・[入金記録](observed/payment.json) |
| G6 | 環境待ち9、承認待ち4、許可0。非公開比較・実機・自然発動・隔離DB・実Officeは未実施 | [準備13行](readiness.md)・[各試験票](g6/README.md) |
| G7準備 | 監査25件を照合。P1全8件に残件があり、人間の最終承認も未取得 | [監査とA01〜A10](audit.md) |

## 明朝の最初の作業

1. QAはリポジトリ直下で Node.js 24 と unzip を使い、下記の最初の3行を実行する。4変種それぞれで候補の個別試験が成功し、補助検査が拒否することを確認する。実DB接続は不要。
2. 修正する場合は構成管理が別候補を作る。LAB-06にロック文の存在・順序、G4集計にT30の作成時と直前の各1回・全条件一致を組み込む。変種で失敗し、原本で成功することを確認し、G4の再固定・再現を経て実測対象を更新する。今回の候補と結果は保存する。
3. 経理担当は[3件の判断事項](tests.md)を確認。実測は[準備台帳](readiness.md)で許可された環境と依存行がそろった単位から開始する。未承認の場合はT-02の独立期待値を優先する。

## ローカル点検の再現

次のコマンドは完了済みの記録を上書きしない。通常・観測付きの試験成績と故障注入の失敗箇所を再確認する。実行時間を含むTAPと、異なるNode・OSの環境情報は別記録とする。

```sh
set -eu
root=work/2026-12-15
node "$root/gaps.mjs"
out=$(mktemp -d)
node "$root/replay.mjs" "$out/run" --forms
node "$root/review.mjs" "$out/run" "$out"
node "$root/members.mjs" "$out/run" "$out"
cmp "$root/classification.json" "$out/classification.json"
cmp "$root/members.md" "$out/members.md"
cmp "$root/observed/children.json" "$out/run/children.json"
diff -r -x README.md "$root/g6" "$out/run/g6"
node "$root/verify.mjs"
```

[開始時の差分](evidence/start.status)と[ファイル指紋](evidence/start.sha256)は作業前の記録。当日計画はチェック欄と結果リンクを更新し、[開始時の本文](evidence/start.txt)を保管した。後続変更があれば当日の照合結果と版を分けて扱う。製品起動、設定・実DB変更、外部送信、依存追加、配布、コミットは行っていない。

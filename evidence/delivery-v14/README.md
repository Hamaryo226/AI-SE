# v0.14.0　納品物の保全・競合と表示

2026-12-14 ｜ R07・A06 ｜ [集計](summary.json) ｜ **実機での確認は0/24点。受入保留**

架空の会員管理案件で、旧番号を持たない会員を8桁の連携先へ送らず保留する条件を追跡した。検証用の資料に限る。顧客提出と通常配布スキルの変更は行っていない。

## データと原本

- [原本保全](../../docs/preservation.md)ではxlsxと、メモリー上だけで扱う疑似xlsmでセルのみ・図形込みの計4通りを試した。各回120セルを変更せず、数式と印刷設定を照合。23種類の誤変更を延べ90回検出し、保護・署名を含む7例を停止した。[記録](../preservation.json)に実VBAの動作や保全は含まない。
- [同期と競合](../../docs/conflicts.md)では18件中8件を反映、10件を保留。原本上書きと保留中の同期出力は各0件。[試験記録](../conflicts.json)と独立試験では、共有文字列の参照先変更や終了タグの空白による索引ずれも検査する。

## 表示の再検査

LibreOfficeDevとPopplerで出力した[表示記録](render.json)を、文字位置・画素差と[独立担当の画像確認](independent.md)で照合した。

| 対象 | 観測内容 |
|---|---|
| [影響調査](render/impact-1.png)・試験結果 [1](render/results-1.png) [2](render/results-2.png) | 表の本文と未承認表示、試験番号00〜10、送信候補4件と保留1件 |
| 説明資料 [1](render/briefing-1.png) [2](render/briefing-2.png) [3](render/briefing-3.png) | 3枚の表示、本文・ノート・テーマの構造。単独配布すると2枚目に承認状態がない |
| [原本](render/before-1.png) → [セルのみ](render/cells-1.png) → [図形込み](render/drawings-1.png) | 7セル、次に記号とラベルだけが変化。中間版は図形が「調整中」のまま残る |

[改善候補](recheck.json)は別に作成した。[影響調査](recheck/impact-1.png)では保留条件を旧番号の有無で明記し、試験結果の[1枚目](recheck/results-1.png)と[2枚目](recheck/results-2.png)で07の改行位置を修正した。2枚目の07で隣り合う文字領域の間隔は3.2ptから69.8ptに拡大した。05の間隔と影響調査の左余白の薄い「x」は再検討が必要。候補は未採用。

## 再現方法

展開先のルートでNode.js 24を使う。上から[集計](summary.json)、[項目別結果](../delivery-quality.json)、[未記入の実機票](../office-field.json)と照合する。

```sh
node tools/delivery.mjs
node tools/delivery-quality.mjs
node tools/office-field.mjs
```

通常の再検査は同梱画像と座標を使う。再描画は承認済みの同じ環境で、soffice・pdftoppm・pdftotext が使えるときだけ行う。次の2つは別々の新規ディレクトリを指定する。フォントや描画環境の差異は個別に調査する。

```sh
node tools/render-review.mjs capture "初回の再描画"
node tools/render-review.mjs capture-recheck "候補の再描画"
```

[品質台帳](../../docs/delivery-quality.md)は52試験で合成・静的検査99項目を確認した。設計目標150項目との差は51項目。両OSのMicrosoft Office、実VBA、印刷と人間の目視は[実機試験手順](../../docs/office-field.md)に従い別に記録する。

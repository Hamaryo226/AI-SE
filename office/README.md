# 納品物の作成と確認

[受入試験 A06](../docs/acceptance.md) の試作。架空の法人会員管理システムで会員番号を8桁から12桁に変更する。法人と新番号の組み合わせで対応表を引き、旧番号がある会員だけ8桁の連携先に送る。旧番号のない会員は保留する。番号の切り詰めは禁止する。

## v0.14.0で確認できること

[納品試験の集計](../evidence/delivery-v14/README.md)は `node tools/delivery.mjs` で再現できる。[原本保全](../docs/preservation.md)と[競合の確認・解消](../docs/conflicts.md)は合成ブックの複製を使う。[両OSの実機試験](../docs/office-field.md)は別途、組織内の検証用端末で実施する。実測値や承認情報は配布物に含めない。

## サンプル

- [Excelの原本](templates/impact.xlsx) と [更新後の影響調査表](examples/membership/impact.xlsx) では、指定した7セルの変更前後を [更新計画](impact.json) で照合できる。対象はシート名「影響調査表」の D3、C8、D16、D17、B25、C25、D25。受入状況は未承認のまま。
- [Excelの印刷結果](examples/membership/impact.pdf) はA4横1ページ。[説明用PowerPoint](examples/membership/briefing.pptx) は送信条件と切り替え前の試験を説明する全3枚。[発表者ノートと本文](briefing.json) は [PowerPointひな型](templates/briefing.pptx) の文字列に対応する。
- [出力の照合記録](examples/membership/report.json) は原本、出力、コンバーター版、更新対象を記録する。参照先は [検証モデルのLAB-US-02とLAB-TC-02](../lab/evidence.json)。提案した試験をすべて実行したという意味はない。

## 再現

リポジトリのルートでNode.js 24を使用する。パッケージ導入は不要。新しいディレクトリを出力先に指定する。

```sh
node --test test/office.test.mjs
node office/generate.mjs "帳票 試作"
```

下記は既に組織で使用を認めたLibreOfficeの `soffice` がPATHにある場合のみ実行する。検証済みの架空Excel原本のハッシュをチェックし、使い捨てのローカルプロファイルでPDFへ変換する。PowerPointは編集可能なまま出力する。PDFは作成日時等でハッシュが変わるため、生成時の記録と突き合わせる。

```sh
node office/generate.mjs "印刷 試作" --pdf
```

PDF出力前に変更計画を確認し、出力後は実際に使用するフォント環境で全ページ・全スライドを表示する。フォント代替による文字化け、行末、改ページ、画像の重なりと承認欄を確認する。外部の変換サービスは使わない。

## 既存の様式への適用

対象は内容を確認済みのローカル原本の複製に限る。更新前に承認された出力先を用意し、対象ブック内のXML部品名、対象セル、前回同期時の値 `base` と構造化データ側の現在値 `value` を [更新計画](impact.json) の形式で定義する。ブックのシート順とXMLファイル名が一致するとは限らないため、ブック内の関係定義を照合する。

```sh
node office/sync.mjs structured office/templates/impact.xlsx office/impact.json 改訂案.xlsx
node office/sync.mjs excel 改訂案.xlsx office/impact.json 抽出結果.json
```

- `structured` は対象セルの前回値を照合し、指定箇所だけ新規ブックに反映する。入力と同じ拡張子を指定する。
- `excel` は指定した文字列をJSONに抽出する。初回は合意済みの共通値を `base` と `value` に設定する。抽出した値は案件のデータ区分に従って管理する。
- どちらでも、正本以外の変更が未反映の場合や同じ項目の異なる変更を検出した場合、出力を保留する。両方の担当者が差分を解消してから再実行する。既存出力先は上書きしない。
- 結合範囲を指定するときは左上セルを使う。例として原本の C8:E8 は C8 で読み書きできる。D8 や E8 を指定した場合は出力を停止する。
- 図形は `drawings` 配列の各項目に `part`（例 `xl/drawings/drawing1.xml`）、`before`（当該部品の展開後SHA-256）、一意な `originalText`、変更後の `text` を指定できる。PNG部品の差し替えには `part`（例 `xl/media/image1.png`）、`before`、`png`（Base64）を使う。共有や参照先が不明な図形・画像は更新を停止する。図形は指定シートから、画像はその描画部品から単独で参照されている必要がある。PNGは4 MiB以下の非インターレース・8ビットのグレーまたはRGB（アルファ付きも可）。検査値と画素を照合し、パレット形式やアニメーションは対象外。逆変換は文字列セルのみ。
- PPTXの変換用APIは `documents.mjs` の `slides(原本Buffer, 項目オブジェクト)`。本文と発表者ノートの単独の `<a:t>{{項目名}}</a:t>` を置き換える。項目名は半角英数字とアンダースコア。既存のテーマやマスターは維持する。

## 検証範囲と残件

- [Windows版Excel・PowerPoint用の実機試験手順](windows.md)を用意した。PowerShellの実行とOffice本体での検証は未実施。
- Mac上でサンプルを生成し、LibreOfficeDev 26.8で出力した全ページと全スライドをPopplerで画像化し、読めることと収まりを確認した。初回の日本語欠落を修正するため、MacのPDF出力時は既存指定がなければ一時フォント設定でシステムフォントを参照する。
- Node.jsのテストでは部品単位での保持、更新競合、保護・署名の検出例、出力ハッシュ等を確認。VBA・図形・画像の差し替え試験には合成した部品を使用した。マクロは実行しない。
- 信頼できる既知の様式を対象とする限定処理。ZIP32・UTF-8・展開前後各64MiBまで。既存の単純な文字列と空セルを対象とし、数式セル、数値セル、リッチテキスト、暗号化、署名、保護付きの更新は対象外。数式の再計算は行わない。任意のXML、署名、埋め込みオブジェクトの完全な判定や無害化はできない。原本の安全性・署名・保護の状態が不明な場合は更新を止める。
- WindowsとMicrosoft Officeでの再現、実際の署名なしマクロ付き様式と実図形・画像での往復、最新の顧客様式への適用、現新比較試験、担当者の目視確認と最終承認は未実施。A06は未検証項目が残る。

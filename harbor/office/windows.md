# Windows版Officeの実機試験

**未実行。** 作成環境はmacOSで、Windows PowerShell 5.1とWindows版Microsoft Officeを利用できない。[スクリプト](verify-windows.ps1)と[静的検査](../test/windows-office.test.mjs)を用意した。静的検査はWindowsでの構文解釈、COMの呼び出し、実機表示を保証しない。

## 対象

[影響調査表](examples/membership/impact.xlsx)と[説明資料](examples/membership/briefing.pptx)の2点だけを開く。どちらも架空の案件で、SHA-256をスクリプト内に固定している。別のファイル、顧客データ、再生成版には使わない。配布元とスクリプト自体の信頼性は別途確認する。

1. 組織が承認したWindows検証端末にWindows PowerShell 5.1とデスクトップ版Excel・PowerPointが導入済みであることを確認する。ネットワーク制限は端末の組織設定を適用する。スクリプトに外部送信処理はない。Office自身の接続、アドイン、印刷設定は端末の管理対象となる。
2. 配布物を同期対象外の固定ローカルドライブに展開する。端末の一時フォルダーも固定ローカルドライブを使う。共有先やリンク経由のパスは使わない。専用の対話セッションでExcel・PowerPointが起動していない状態にし、実行中は他のブックや資料を開かない。
3. リポジトリのルートから、許可された実行ポリシーで下記を実行する。組織の署名要件、保護ビュー、実行制限によって停止した場合は未検証とし、制限を変更しない。

```powershell
powershell.exe -NoProfile -STA -File .\office\verify-windows.ps1
```

二つの原本はハッシュ照合から終了まで書き換えを防ぐために読み取りロックする。各アプリでマクロを無効にし、読み取り専用で開く。Excelは外部リンクを更新しない。PowerPointのOpenにはリンク更新を指定する引数がないため、外部リンクを含まないと検査した同梱版だけを許可し、リンク更新メソッドを呼ばない。スクリプトは既存のOfficeプロセスを検出すると中止し、処理後は自分が開いた文書を閉じ、他の文書がない場合にアプリを終了する。例外時にも終了処理を試みる。プロセスを強制終了しない。

## 判定と証跡

表示された一時フォルダー内の新規ディレクトリ `AI-SE 帳票確認 <GUID>` を確認する。失敗時は途中のファイルが残る場合がある。終了コードが0で、今回の `report.json` が存在することを確認する。PDFの先頭識別子とハッシュだけでは内容やページ数を判定できないため、表示確認を別に行う。

| ファイル | 自動確認 | 担当者による確認 |
|---|---|---|
| impact.pdf | 初期表示名「影響調査表」の変更7セルと未承認欄E25を照合し、印刷設定を尊重して出力 | A4横1ページ、先頭ゼロの表記、改訂履歴、罫線、右端の試験条件に欠けがない。 |
| briefing.pdf | 3枚すべてが表示対象。各題名、テーマのアクセント1が #156082 と一致。各マスター名も記録 | 全3ページの順序、文字化け・重なり・行末・代替フォントの影響、ノートの誤印刷がない。 |
| report.json | 実行日時、OS、製品版、固定入力ハッシュ、照合対象、PDFのSHA-256を記録 | 当該版と結果を照合する。目視結果、確認者、日時、指摘と再試験を別の受入記録へ残す。 |

別環境で作成したPDFは日時やフォントによってバイナリが異なる。比較対象は表示内容とレイアウトとする。自動処理は目視確認と人間の承認を記録しない。実際のマクロ付きファイル、図形・画像の変更、顧客様式での動作は別試験とする。

## 参照資料

- [ExcelのOpenと外部リンク](https://learn.microsoft.com/en-us/office/vba/api/excel.workbooks.open)、[Excelのマクロ制御](https://learn.microsoft.com/en-us/office/vba/api/excel.application.automationsecurity)、[印刷設定を使うPDF出力](https://learn.microsoft.com/en-us/office/vba/api/excel.worksheet.exportasfixedformat)
- [PowerPointのOpen](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.presentations.open)、[PowerPointのマクロ制御](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.application.automationsecurity)、[テーマ色](https://learn.microsoft.com/en-us/office/vba/api/office.themecolorscheme.colors)、[PDF保存](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.presentation.saveas)

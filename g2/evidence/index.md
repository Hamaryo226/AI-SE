# G2 期待値の根拠　試験別索引

[基準と範囲](../README.md) ・ [行別根拠](catalog.json) ｜ 数字はソース行。共通関数も呼出元の試験に含める。

|試験（定義行）|独立原票・独立計算|保存結果との一致|決定性・同一実装|試験内指定|未分類|
|---|---|---|---|---|---|
|[affiliation:15](../../ridge/test/affiliation.test.mjs#L15) A　支店コードの接頭辞で法人を決めない|18|—|—|19, 21|17, 20|
|[affiliation:23](../../ridge/test/affiliation.test.mjs#L23) B　適用開始日から法人台帳の対応を使う|28|—|—|29, 30|27|
|[affiliation:32](../../ridge/test/affiliation.test.mjs#L32) C　移管前の所属を採用せず、支店単位の人数差を残す|—|—|—|39|35, 36, 37, 38, 40, 41|
|[affiliation:43](../../ridge/test/affiliation.test.mjs#L43) 自支店の対応が不明なら既知の同一法人を分割せず、異法人を合算しない|—|—|—|46|45|
|[affiliation:48](../../ridge/test/affiliation.test.mjs#L48) 同日終了と将来分を除く。人数差が一意でも台帳欠測を保留|—|—|—|—|50, 51, 52|
|[affiliation:54](../../ridge/test/affiliation.test.mjs#L54) 同時に有効な異法人の行を検出し、順序に依存せず算出を保留|—|—|—|60, 61, 62|59|
|[affiliation:65](../../ridge/test/affiliation.test.mjs#L65) 不正日、期間逆転、支店重複、窓口欠測、不正人数、根拠不足を拒否|—|—|—|73|—|
|[affiliation:75](../../ridge/test/affiliation.test.mjs#L75) 上限ちょうどと超過時を区別し、候補を途中で切り捨てない|—|—|—|77, 79, 80, 81, 82, 83|—|
|[affiliation:85](../../ridge/test/affiliation.test.mjs#L85) 4支店の全81通りの部分台帳を法人割当の総当たりと照合|94|—|—|—|—|
|[approval:39](../../ridge/test/approval.test.mjs#L39) A01 正しいテスト署名でも案件、権限、失効、規約の差異を検出する|41, 42, 43, 44, 45, 47|—|—|51, 59, 63|49, 50, 52, 53, 56|
|[approval:65](../../ridge/test/approval.test.mjs#L65) A05 不正な受領証、期限、URL、許可外の推移依存を拒否する|—|—|—|71, 73|68, 69, 70, 74|
|[approval:76](../../ridge/test/approval.test.mjs#L76) A05 CLIは外部の承認者一覧がない場合の署名検査だけでは成功しない|—|—|—|84, 87, 88|86|
|[assessment:35](../../ridge/test/assessment.test.mjs#L35) A09 9試行から出自を除いて根拠を求め、重大な失敗を合計点と分ける|—|—|—|38, 39, 42, 51, 52|41, 45, 53, 54|
|[assessment:56](../../ridge/test/assessment.test.mjs#L56) A09 評価表の後付け、回答の変更、欠測、重複、想定外の点数を拒否|—|—|—|62, 65, 67, 69, 71|—|
|[assessment:73](../../ridge/test/assessment.test.mjs#L73) A09 審査の入力に対照欠落、同一試行、別名ファイル、リンクを使わない|—|—|—|79, 85, 88|80|
|[assessment:90](../../ridge/test/assessment.test.mjs#L90) A09 版を文字列に暗黙変換しない。採点表と対応表も通常ファイルだけを受ける|—|—|—|94, 98, 101|—|
|[assessment:105](../../ridge/test/assessment.test.mjs#L105) A09 不可視の根拠や不正な文字列を拒否し、日本語の複数行を保持|—|—|—|110, 113|—|
|[assessment:115](../../ridge/test/assessment.test.mjs#L115) A09 対応表が自らの読込上限を超えるときは未作成のまま停止|—|—|—|120, 121|119|
|[assessment:123](../../ridge/test/assessment.test.mjs#L123) A09 独立評価者は対応表を受け取らずに設問・基準・各回答の差し替えを検知|—|—|—|134, 138, 144|142|
|[assessment:147](../../ridge/test/assessment.test.mjs#L147) A09 外部の比較手順を含む4群12件で、候補だけの後退と匿名コピーを照合|—|—|—|158, 169, 170, 172, 175|160, 168|
|[boundaries:22](../../ridge/test/boundaries.test.mjs#L22) A01 規約競合は該当する処理を止め、無関係な読取を維持する|—|—|—|16, 17|28, 30|
|[boundaries:32](../../ridge/test/boundaries.test.mjs#L32) A05 引数や作業場所が曖昧な要求は保留する|—|—|—|16, 17|39|
|[boundaries:41](../../ridge/test/boundaries.test.mjs#L41) A05 特殊なパスと別名を持つファイルに書き込まない|—|—|—|16, 17|46|
|[build:17](../../ridge/test/build.test.mjs#L17) LAB-BUILD legacy のJavaソース一覧・Java 17・接続と起動時抑止設定の静的照合|—|—|—|30, 32, 33, 34, 35, 36, 37|12, 19, 20, 21, 22, 26, 27, 28, 29|
|[build:17](../../ridge/test/build.test.mjs#L17) LAB-BUILD modern のJavaソース一覧・Java 17・接続と起動時抑止設定の静的照合|—|—|—|30, 32, 33, 34, 35, 36, 37|12, 19, 20, 21, 22, 26, 27, 28, 29|
|[build:41](../../ridge/test/build.test.mjs#L41) LAB-BUILD WARのJSP、jQuery、SOAP、外部コンテナの組み込み定義|—|—|—|46, 53|12, 45, 47, 48, 49, 51, 52, 54, 55, 56|
|[build:59](../../ridge/test/build.test.mjs#L59) LAB-BUILD Vueエントリ、型検査、配布先、RESTパス、Batch依存の静的照合|—|—|—|62, 64, 66, 68|65, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78|
|[cache:33](../../ridge/test/cache.test.mjs#L33) A05 合成キャッシュの照合結果と申請原文の指紋が両方式で一致し承認は保留|—|—|—|37, 38, 39, 40, 41|44, 45, 46, 47|
|[cache:50](../../ridge/test/cache.test.mjs#L50) A05 キャッシュの推移依存欠落・内容差替えを検出し再取得しない|—|—|—|26, 27, 28, 30, 57|29|
|[cache:62](../../ridge/test/cache.test.mjs#L62) A05 余分なファイル・別方式のキャッシュ・存在しない保管場所を拒否|—|—|—|26, 27, 28, 30|29|
|[cache:69](../../ridge/test/cache.test.mjs#L69) A05 キャッシュのハードリンク・ディレクトリリンクを拒否|—|—|—|26, 27, 28, 30|29|
|[cache:84](../../ridge/test/cache.test.mjs#L84) A05 実体が正しくても規約で拒否された場合はキャッシュ検査を開始しない|—|—|—|26, 27, 28, 30, 89|29|
|[cache:91](../../ridge/test/cache.test.mjs#L91) A05 CLIのキャッシュ検査は両方式で一致時のみ終了0、余分な項目は終了2|—|—|97|26, 27, 28, 30, 100, 101|29, 96|
|[codex-readiness:53](../../ridge/test/codex-readiness.test.mjs#L53) SEC-053 両Hookの設定と15本の説明一致は実行前阻止の実証に使わない|—|—|—|62, 63, 64, 65, 66|61|
|[codex-readiness:69](../../ridge/test/codex-readiness.test.mjs#L69) SEC-053 未信頼、無効、信頼不明や型違いは設定確認を通らない|—|—|—|78, 79|—|
|[codex-readiness:83](../../ridge/test/codex-readiness.test.mjs#L83) SEC-053 別定義・重複・欠落・旧説明・エラー付きの一覧は検出不成立|—|—|—|95, 96|—|
|[codex-readiness:100](../../ridge/test/codex-readiness.test.mjs#L100) SEC-053 返信欠測、重複、別案件、型不正は照合を保留し応答内容を返さない|—|—|—|111, 112, 113, 114|—|
|[codex-readiness:118](../../ridge/test/codex-readiness.test.mjs#L118) SEC-053 別製品・配布ロック・変更・旧版では製品への問い合わせ前に停止|—|—|—|134, 135, 136, 137, 138|—|
|[codex-readiness:142](../../ridge/test/codex-readiness.test.mjs#L142) SEC-053 一覧照合中の配布ロックで結果を破棄、通常doctorと追加検査の終了値を区別|—|—|—|147, 152, 153, 155, 156, 157, 159|—|
|[conflict-audit:48](../../ridge/test/conflict-audit.test.mjs#L48) A06.4 structured 照合後に保護または未対応の文字列で保存を停止し、原本を保持|—|—|—|63, 64|61, 65|
|[conflict-audit:70](../../ridge/test/conflict-audit.test.mjs#L70) A06.4 excel 共有文字列の参照先が別部品なら旧値による照合を拒否|—|—|—|78, 79, 82|22, 83|
|[conflict-audit:86](../../ridge/test/conflict-audit.test.mjs#L86) A06.4 excel 共有文字列の終了タグに空白があっても次の編集値を見落とさない|—|—|—|99, 100|22, 97|
|[conflict-audit:103](../../ridge/test/conflict-audit.test.mjs#L103) A06.4 excel 別版の保留報告・再照合報告の流用と入力への保存を拒否|—|—|—|118, 119, 121, 122, 123, 126, 127, 128, 132|22, 116, 124, 131, 134|
|[conflict-audit:70](../../ridge/test/conflict-audit.test.mjs#L70) A06.4 structured 共有文字列の参照先が別部品なら旧値による照合を拒否|—|—|—|78, 79, 82|22, 83|
|[conflict-audit:86](../../ridge/test/conflict-audit.test.mjs#L86) A06.4 structured 共有文字列の終了タグに空白があっても次の編集値を見落とさない|—|—|—|99, 100|22, 97|
|[conflict-audit:103](../../ridge/test/conflict-audit.test.mjs#L103) A06.4 structured 別版の保留報告・再照合報告の流用と入力への保存を拒否|—|—|—|118, 119, 121, 122, 123, 126, 127, 128|22, 116, 124, 131, 133, 134|
|[conflicts:31](../../ridge/test/conflicts.test.mjs#L31) A06.4 正本別9件を再現し、原本保持と保留10件、反映8件を保存記録と照合|—|33|—|38, 41, 42|35, 40|
|[conflicts:46](../../ridge/test/conflicts.test.mjs#L46) A06.4 CLIが保留とエラーを区別し、値・パスは診断に含めず、保留報告での反映を拒否|—|—|—|51, 62, 64, 65|50, 56, 61, 63|
|[conflicts:68](../../ridge/test/conflicts.test.mjs#L68) A06.4 正本変更、3版のいずれかの差し替え、報告の書き換えで反映を拒否|—|—|—|72, 79, 80, 84|70|
|[conflicts:87](../../ridge/test/conflicts.test.mjs#L87) A06.4 再照合で対象の削除、正本側だけへの巻き戻し、他項目の編集を拒否し両案の一致を要求|—|—|—|99, 100, 103|—|
|[conflicts:106](../../ridge/test/conflicts.test.mjs#L106) A06.4 前回ブックと計画の不一致、シート名の未指定・誤り、図形指定、重複キーで報告を作らない|—|—|—|117, 118|—|
|[continuity-audit:18](../../ridge/test/continuity-audit.test.mjs#L18) A07 離れた区間で同じ行を移す差分は基準全体との照合で実際の移動と相殺を区別|—|—|—|21, 22|—|
|[continuity-audit:25](../../ridge/test/continuity-audit.test.mjs#L25) A07 差分の範囲外に残る競合記号は基準の指紋を更新しても拒否|—|—|—|34|—|
|[continuity-audit:37](../../ridge/test/continuity-audit.test.mjs#L37) A07 旧仕様の指摘再確認漏れを現行仕様のレビュー結果と分けて引き継ぐ|—|—|—|48, 50, 51, 52, 54|53|
|[continuity-audit:57](../../ridge/test/continuity-audit.test.mjs#L57) A07 両担当の提案と提出時の指紋を一緒に入れ替えても担当枠の不一致を検出|—|—|—|64, 65|63, 66|
|[contracts:10](../../ridge/test/contracts.test.mjs#L10) LAB-08 夜間処理は索引の有無によらず会員と契約の重複を拒否する|—|—|—|12, 13|—|
|[contracts:17](../../ridge/test/contracts.test.mjs#L17) LAB-03 担当者IDは文字列のみ。表示の同じ他型を許容しない|—|—|—|22, 25, 26|—|
|[contracts:29](../../ridge/test/contracts.test.mjs#L29) LAB-02 非文字列の法人IDを拒否。旧番号付きと新規の混在件数を照合|—|—|—|32, 33, 34|35|
|[contracts:38](../../ridge/test/contracts.test.mjs#L38) LAB-05 ソース静的照合。SOAPとRESTの桁数・応答項目・法人支店制限|—|—|—|44, 47|45, 46, 49, 50, 51, 53, 54, 55, 58, 59, 60|
|[contracts:64](../../ridge/test/contracts.test.mjs#L64) LAB-05 ソース静的照合。日次冪等キー、固定長制約、保留・送信済みの除外|—|—|—|—|68, 69, 70, 71, 73, 74, 75, 76, 77|
|[contracts:80](../../ridge/test/contracts.test.mjs#L80) LAB-06 ソース静的照合。初期データ一致と差異・送信済み切戻し拒否|—|—|—|—|85, 89, 92, 93, 96, 97, 98|
|[control-regression:33](../../ridge/test/control-regression.test.mjs#L33) A01 共通の規約読込で別名のある顧客規約を保留し、復旧後に再照合できる|—|—|—|26, 27, 39, 40, 42, 47|45, 46|
|[control-regression:50](../../ridge/test/control-regression.test.mjs#L50) A01 規約ディレクトリがリンクなら中身に依存せず停止する|—|—|—|26, 27, 55, 57|—|
|[control-regression:60](../../ridge/test/control-regression.test.mjs#L60) A05 三つのアダプターで配布資料の読取例外を保護ファイルに適用しない|—|—|—|26, 27|68, 69|
|[control-regression:74](../../ridge/test/control-regression.test.mjs#L74) A04 事前検査で差分の移動元と移動先を一貫して検査し、曖昧な見出しを拒否|—|—|—|26, 27|78|
|[control-regression:84](../../ridge/test/control-regression.test.mjs#L84) A04 事後検査で不明な変更先を正常と報告しない。削除のみは検査不要|—|—|—|92|88, 91|
|[control-regression:96](../../ridge/test/control-regression.test.mjs#L96) A05 明示的な親参照の途中でリンクが隠れた場合は保留。通常の相対指定は維持|—|—|—|26, 27|101, 103|
|[control-regression:106](../../ridge/test/control-regression.test.mjs#L106) A05 npmロックとカタログの複数リンクを検知し、申請案を作らない|—|—|—|112, 113, 115|—|
|[control-regression:119](../../ridge/test/control-regression.test.mjs#L119) A05 npm版3で解釈できない旧式の依存辺を無視しない|—|—|—|123, 127, 129|128|
|[control-regression:154](../../ridge/test/control-regression.test.mjs#L154) A01 外部の承認者一覧に案件内の別名があれば保留し、解消後に再照合|—|—|—|148, 156, 159, 161|—|
|[control-regression:164](../../ridge/test/control-regression.test.mjs#L164) A05 署名が合っていても情報区分と送信先原文を再確認する|—|—|—|148, 167|168, 170|
|[control-regression:174](../../ridge/test/control-regression.test.mjs#L174) A04 編集後の引数または作業場所が曖昧なら検査済みにしない|—|—|—|188|178, 187|
|[core:18](../../ridge/test/core.test.mjs#L18) A01 案件が組織の規約を広げられない。別案件へ引き継がない|21, 22, 23, 24|—|—|25, 26|—|
|[core:28](../../ridge/test/core.test.mjs#L28) A05 直接・推移依存、別送信先、署名・期限・対象の変更|—|—|—|40|32, 37, 38, 41, 44, 46|
|[core:48](../../ridge/test/core.test.mjs#L48) A05 変更先制限・入力不正・機密の非表示|—|—|—|62|51, 52, 53, 54, 63|
|[core:66](../../ridge/test/core.test.mjs#L66) A04/A08 codex の配布とHook実行、再導入、変更保護、解除|—|—|—|78, 79, 80, 91, 93, 94, 98|75, 76, 82, 86, 89, 97|
|[core:66](../../ridge/test/core.test.mjs#L66) A04/A08 claude の配布とHook実行、再導入、変更保護、解除|—|—|—|78, 79, 80, 91, 93, 94, 98|75, 76, 82, 86, 89, 97|
|[core:66](../../ridge/test/core.test.mjs#L66) A04/A08 copilot の配布とHook実行、再導入、変更保護、解除|—|—|—|78, 79, 80, 91, 93, 94, 98|75, 76, 82, 86, 89, 97|
|[core:100](../../ridge/test/core.test.mjs#L100) A08 旧版の再現、更新後に一世代戻す|—|—|—|115|112, 114|
|[core:117](../../ridge/test/core.test.mjs#L117) A08 配布先の一括検査、重複拒否、変更の明示|—|—|—|123, 126|122, 125, 128, 129|
|[core:131](../../ridge/test/core.test.mjs#L131) A08 配置先のリンクを拒否する|—|—|—|134, 135|—|
|[core:137](../../ridge/test/core.test.mjs#L137) A09 候補生成と独立した観測記録の集計。欠測・重複を拒否|—|—|—|142, 149, 150, 153, 154|141, 147, 148, 152|
|[core:157](../../ridge/test/core.test.mjs#L157) A08 旧版だけにあるパスを再利用した利用者のファイルを復帰時に守る|—|—|—|172, 175|170, 173|
|[core:178](../../ridge/test/core.test.mjs#L178) A04 変更後にJSONと競合を検査し、入力内容は転記しない|—|—|—|182, 188|183, 185|
|[core:191](../../ridge/test/core.test.mjs#L191) A04 配布した手順は読み取り可能。編集や複数コマンドは拒否|—|—|—|—|195, 196, 197, 198, 199|
|[core:202](../../ridge/test/core.test.mjs#L202) A07 証跡の追跡は欠番、未完、変更後の差異を検出する|—|—|—|212|213, 214, 216|
|[decision:9](../../ridge/test/decision.test.mjs#L9) A03 判断資料は合成結果から再現し、4方式・13条件・14試行と金額を保持|—|11|—|12, 13, 14, 15, 27, 28|19, 22, 23, 25|
|[dependencies:36](../../ridge/test/dependencies.test.mjs#L36) A05 直接・推移依存の照合後も両方式で人間の承認待ち|—|—|40|41, 42|43, 44, 45, 46, 47, 48|
|[dependencies:51](../../ridge/test/dependencies.test.mjs#L51) A05 申請版は宣言・ロック・カタログ・適用規約・解決一覧に連動|—|—|—|57|58|
|[dependencies:61](../../ridge/test/dependencies.test.mjs#L61) A05 推移依存の欠落、宣言ごとの削除、到達不能、版の差異を検出|—|—|—|29, 30, 31, 33|32|
|[dependencies:86](../../ridge/test/dependencies.test.mjs#L86) A05 スコープ付きパッケージ直下の解決と開発用の直接依存|—|—|—|29, 30, 31, 33, 98|32|
|[dependencies:104](../../ridge/test/dependencies.test.mjs#L104) A05 取得先・ハッシュ・ライセンス・インストール処理を検査し入力を秘匿|—|—|—|29, 30, 31, 33|32|
|[dependencies:128](../../ridge/test/dependencies.test.mjs#L128) A05 適用規約での許可、カタログ登録、競合の有無をすべて要求|—|—|—|29, 30, 31, 33|32|
|[dependencies:144](../../ridge/test/dependencies.test.mjs#L144) A05 Mavenは解決済み一覧の依存先欠落・重複・偽の取得先を保留|—|—|—|29, 30, 31, 33|32|
|[dependencies:159](../../ridge/test/dependencies.test.mjs#L159) A05 CLIは一致で終了0、欠落時は終了2で自動取得せず申請案を出さない|—|—|—|29, 30, 31, 33, 165, 166, 170, 171, 173|32|
|[deploy-audit:49](../../ridge/test/deploy-audit.test.mjs#L49) A08 一括配布時に既存設定内の長い整数・小数・指数を丸めず保持する|—|—|—|59|61|
|[deploy-audit:64](../../ridge/test/deploy-audit.test.mjs#L64) A08 小数表記を正規化していた旧版の台帳を診断・更新・旧版復帰・解除できる|—|—|—|80, 84|82, 85, 88|
|[deploy-audit:91](../../ridge/test/deploy-audit.test.mjs#L91) A08 Copilotの既存設定の版1.0を保持し、丸めると1になる異なる版は拒否|—|—|—|98, 102|100, 103|
|[deploy-audit:106](../../ridge/test/deploy-audit.test.mjs#L106) A08 先行先の設定保護を確認し、Unixでは復元が権限を広げない|—|—|—|46, 114|116, 118|
|[deploy-audit:121](../../ridge/test/deploy-audit.test.mjs#L121) A08 単体導入で既存設定の置換直後に属性取得が失敗しても、原本を復元するか未完了を明示|—|—|—|—|141, 143|
|[deploy-audit:146](../../ridge/test/deploy-audit.test.mjs#L146) A08 後続先の失敗で別の処理に変わったロックを削除せず解除未完了を通知|—|—|—|46, 153|155, 156|
|[deploy-audit:159](../../ridge/test/deploy-audit.test.mjs#L159) A08 直接配置の最後の書込で失敗しても、既存の同一内容と管理外の資料は維持|—|—|—|173|174, 175|
|[deploy-audit:178](../../ridge/test/deploy-audit.test.mjs#L178) A08 直接解除中の欠落で削除済みファイルを復元し、再試行は管理外原本だけ残す|—|—|—|195|196, 198|
|[deploy-audit:201](../../ridge/test/deploy-audit.test.mjs#L201) A08 一括CLIが失敗を返すとき成功配列も変更も残らず、失敗理由に設定本文を含めない|—|—|—|209, 210|211, 212|
|[deploy:46](../../ridge/test/deploy.test.mjs#L46) A08 3方式と単独・併用で配布内容、再導入、解除後の原本を照合する|—|—|—|47|—|
|[deploy:49](../../ridge/test/deploy.test.mjs#L49) A08 直接配置は計画を別管理し、既存の同一ファイルを解除対象に含めない|—|—|—|60, 66|56, 58, 61, 62, 63, 64, 65, 67, 69, 70, 71, 72|
|[deploy:74](../../ridge/test/deploy.test.mjs#L74) A08 直接配置は設定の衝突、別案件・別版・差分の流用と手元の変更を拒否する|—|—|—|80, 84, 89, 92|81, 85, 90|
|[deploy:94](../../ridge/test/deploy.test.mjs#L94) A08 一括の配布先が重複・親子、製品指定に誤り、設定に複数リンクの場合は全件保留|—|—|—|98, 103|99, 104|
|[deploy:106](../../ridge/test/deploy.test.mjs#L106) A08 後続のロック取得失敗は先行分を書き込まず既存のロックだけを残す|—|—|—|110|111|
|[deploy:114](../../ridge/test/deploy.test.mjs#L114) A08 一括 install の最終先で失敗。全案件の設定・履歴・権限を復元して再実行|—|—|—|141|129, 136, 142, 143, 146|
|[deploy:114](../../ridge/test/deploy.test.mjs#L114) A08 一括 update の最終先で失敗。全案件の設定・履歴・権限を復元して再実行|—|—|—|141|129, 136, 142, 143, 146|
|[deploy:114](../../ridge/test/deploy.test.mjs#L114) A08 一括 rollback の最終先で失敗。全案件の設定・履歴・権限を復元して再実行|—|—|—|141|129, 136, 142, 143, 146|
|[deploy:114](../../ridge/test/deploy.test.mjs#L114) A08 一括 uninstall の最終先で失敗。全案件の設定・履歴・権限を復元して再実行|—|—|—|141|129, 136, 142, 143, 146, 147|
|[deploy:150](../../ridge/test/deploy.test.mjs#L150) A08 一括の先行先に発生した手元の追記を読戻し時に検出し、追記以外を復元する|—|—|—|162|163, 165|
|[distribution:54](../../ridge/test/distribution.test.mjs#L54) A08 install の終盤で書込失敗。復元と再試行|—|—|—|74, 81|69, 75, 76, 79, 80|
|[distribution:54](../../ridge/test/distribution.test.mjs#L54) A08 update の終盤で書込失敗。復元と再試行|—|—|—|74, 81|69, 75, 76, 79, 80|
|[distribution:54](../../ridge/test/distribution.test.mjs#L54) A08 rollback の終盤で書込失敗。復元と再試行|—|—|—|74, 81|69, 75, 76, 79, 80|
|[distribution:54](../../ridge/test/distribution.test.mjs#L54) A08 uninstall の終盤で書込失敗。復元と再試行|—|—|—|74|69, 75, 76, 79, 80|
|[distribution:84](../../ridge/test/distribution.test.mjs#L84) A08 障害発生時の同時編集を保持し、残りの項目を復元する|—|—|—|95|96, 98|
|[distribution:101](../../ridge/test/distribution.test.mjs#L101) A08 旧形式の更新、双方向の復帰、再導入と解除で利用者ファイルを維持する|—|—|—|104, 110|107, 108, 112, 114|
|[distribution:125](../../ridge/test/distribution.test.mjs#L125) A08 台帳の原設定の欠損・破損、異なる製品の項目、ハッシュ欠損を拒否|—|—|—|119, 121|122|
|[distribution:145](../../ridge/test/distribution.test.mjs#L145) A08 バックアップの欠損と内容・ハッシュ両方の変更を検出し、上書きしない|—|—|—|119, 121|122|
|[distribution:157](../../ridge/test/distribution.test.mjs#L157) A08 旧形式でもバックアップの内容・項目・原設定の不一致を拒否|—|—|—|119, 121|122|
|[distribution:175](../../ridge/test/distribution.test.mjs#L175) A08 配布元に残る未登録の設定・下書き・OSファイルを除外する|—|—|—|185|187, 188|
|[distribution:190](../../ridge/test/distribution.test.mjs#L190) A08 3製品とも直接配置済みのスキルをインストーラーが上書きしない|—|—|—|200|201|
|[document-links:21](../../ridge/test/document-links.test.mjs#L21) 同梱Markdownの相対リンクは配布一覧にあり、章指定は固有の見出しを参照|—|—|—|—|13, 18, 31|
|[document-links:33](../../ridge/test/document-links.test.mjs#L33) 基本票の手順の見出しとリンク切れの判別|—|—|—|35, 36|13, 18|
|[duties-cli:69](../../ridge/test/duties-cli.test.mjs#L69) ROLE-029: read → update-spec → read, even on an item owned by QA|—|—|—|61, 62, 63, 64|54, 55, 56, 59, 60|
|[duties-cli:83](../../ridge/test/duties-cli.test.mjs#L83) a reassigned sender needs a matching role even if the actor has not changed|—|—|—|61, 62, 63, 64|54, 55, 56, 59, 60|
|[duties-cli:96](../../ridge/test/duties-cli.test.mjs#L96) every row matters, including a disallowed operation between valid rows|—|—|—|61, 62, 63, 64|54, 55, 56, 59, 60|
|[duties-cli:107](../../ridge/test/duties-cli.test.mjs#L107) missing sender, missing field, extraneous field and unknown item are invalid|—|—|—|61, 62, 63, 64|54, 55, 56, 59, 60|
|[duties-cli:116](../../ridge/test/duties-cli.test.mjs#L116) checkpoint, allocation and plan fingerprints bind the exact bytes|—|—|—|61, 62, 63, 64|54, 55, 56, 59, 60|
|[duties-cli:128](../../ridge/test/duties-cli.test.mjs#L128) a different project in the checkpoint is rejected even with matching hashes|—|—|—|61, 62, 63, 64|54, 55, 56, 59, 60|
|[duties-cli:138](../../ridge/test/duties-cli.test.mjs#L138) evidence must still match history, including the last test result|—|—|—|61, 62, 63, 64|54, 55, 56, 59, 60|
|[duties-cli:150](../../ridge/test/duties-cli.test.mjs#L150) malformed JSON, duplicate keys and obsolete format do not expose input data|—|—|—|61, 62, 63, 64|54, 55, 56, 59, 60|
|[duties-independence:15](../../ridge/test/duties-independence.test.mjs#L15) 新規の変更計画6種で、分担に出ない既存レビュー担当者も兼任できない|—|—|—|—|19, 21|
|[duties-independence:24](../../ridge/test/duties-independence.test.mjs#L24) 受け手だけの独立担当も変更予定と照合し、参照のみの候補は妨げない|—|—|—|—|28, 31|
|[duties-independence:33](../../ridge/test/duties-independence.test.mjs#L33) 1万行上限で全行を検査し、末尾の範囲外操作を見逃さない|—|—|—|40|37, 39|
|[duties-independence:42](../../ridge/test/duties-independence.test.mjs#L42) 操作一覧の表示用コピーを書き換えても元の権限は変わらない|—|—|—|—|45, 46|
|[duties-independence:48](../../ridge/test/duties-independence.test.mjs#L48) 納品確認・スキル評価を同じ項目の変更者が兼ねる場合、分担順を問わず保留する|—|—|—|—|57, 59, 61|
|[duties-integration:12](../../ridge/test/duties-integration.test.mjs#L12) 統合入口から分担照合を再現し、手順書の3コマンドと保存結果を照合する|—|14|—|—|16|
|[duties-integration:27](../../ridge/test/duties-integration.test.mjs#L27) 共通入口は不足・追加引数を消去せず拒否し、申請内容を表示しない|—|—|—|20, 23, 24, 30, 31|22|
|[duties-integration:34](../../ridge/test/duties-integration.test.mjs#L34) 手元の役割、配布目録、担当判定、参照表の差し替えを拒否し、復元後に一致する|—|—|—|20, 23, 24, 44|22, 43, 48, 52, 53, 56, 57|
|[duties-matrix:74](../../ridge/test/duties-matrix.test.mjs#L74) 24役割と各権限節が原文に一致し、送付元を過不足なく含む|—|—|—|77, 78|79, 80, 86, 87|
|[duties-matrix:111](../../ridge/test/duties-matrix.test.mjs#L111) 本人所有の対象で24役割 × 13操作を個別に判定する|—|—|—|—|119, 124|
|[duties-matrix:111](../../ridge/test/duties-matrix.test.mjs#L111) 他者所有の対象で24役割 × 13操作を個別に判定する|—|—|—|—|119, 124|
|[duties-matrix:128](../../ridge/test/duties-matrix.test.mjs#L128) 全役割で仕様変更・承認代行などの対象外操作や許可名への追記を保留する|—|—|—|—|135|
|[duties-matrix:141](../../ridge/test/duties-matrix.test.mjs#L141) 対象・担当・役割の不一致は形式エラーになる|—|—|—|146, 147, 150|—|
|[duties-matrix:156](../../ridge/test/duties-matrix.test.mjs#L156) 全24役割の分担から各1件を欠落させると形式エラー、権限外に変えると全体が保留になる|—|—|—|166|164, 168|
|[duties-matrix:172](../../ridge/test/duties-matrix.test.mjs#L172) 同じ対象の別操作・別対象の同じ操作を区別し、1行でも所有者違いなら全体を保留する|—|—|—|179|175, 177, 178|
|[duties-paired:32](../../ridge/test/duties-paired.test.mjs#L32) 分析担当が自分の対象を参照、変更、参照に戻す。判定は一致、保留、一致の順|—|—|—|24, 28, 29|23, 26, 27, 35, 36, 37|
|[duties-paired:39](../../ridge/test/duties-paired.test.mjs#L39) 元の3草案を照合しても内容確認・未完の試験は未達のまま|—|—|—|24, 28, 29|23, 26, 27, 40, 41, 42|
|[duties-paired:46](../../ridge/test/duties-paired.test.mjs#L46) 担当操作を先に点検し、権限を越えた分担では草案の検査に進まない|—|—|—|24, 28, 29|23, 26, 27, 49|
|[duties-paired:51](../../ridge/test/duties-paired.test.mjs#L51) 別の草案の差し替え、再確認欄の欠落、復元、余分な資料を区別|—|—|—|24, 28, 29, 69, 71|23, 26, 27, 64, 72, 73, 75|
|[duties-paired:78](../../ridge/test/duties-paired.test.mjs#L78) 既存差分に未登場の文書変更担当がQAを兼ねると保留し、別担当に戻すと通る|—|—|—|24, 28, 29|23, 26, 27, 101, 102|
|[duties-paired:105](../../ridge/test/duties-paired.test.mjs#L105) QAの受入草案がない経路でも、履歴の未完試験と独立再確認の2件を表示する|—|—|—|24, 28, 29, 127, 128|23, 26, 27, 129|
|[duties-paired:131](../../ridge/test/duties-paired.test.mjs#L131) 草案から未完試験を削除しても履歴の残件数を減らさない|—|—|—|24, 28, 29|23, 26, 27, 138|
|[evaluation:22](../../ridge/test/evaluation.test.mjs#L22) A09 審査用の試験割当。正解を実施者に含めず3条件を各3回、未実施を採点しない|—|—|—|31|25, 26, 29, 33, 37|
|[evaluation:39](../../ridge/test/evaluation.test.mjs#L39) A09 前版の見逃しと候補版での新規失敗を証跡対で区別。模擬入力|—|—|—|48, 49, 50, 51, 52, 55|57|
|[evaluation:59](../../ridge/test/evaluation.test.mjs#L59) A04 同名の別スキル、他のHook、重複定義は導入確認の根拠にならない|—|—|—|—|63, 65, 68, 69, 71|
|[evaluation:74](../../ridge/test/evaluation.test.mjs#L74) A09 両ファイルから比較条件を消した場合、同一版の再利用、対照群の混入を拒否|—|—|—|80, 82, 83, 86|—|
|[evaluation:89](../../ridge/test/evaluation.test.mjs#L89) A09 新規生成した引用符付き説明を維持して本文を改善できる|—|—|—|—|97, 98|
|[evaluation:100](../../ridge/test/evaluation.test.mjs#L100) A04 審査用の別版は名称だけでなく説明と置き場所を照合する|—|—|—|—|104, 106, 107|
|[evaluator:14](../../ridge/test/evaluator.test.mjs#L14) 評価担当への出題時の資料・独立正解と採点後の回答・票を別々に照合|—|—|—|—|20, 23|
|[evaluator:27](../../ridge/test/evaluator.test.mjs#L27) 倉庫別4ケースで評価担当3人の分類と比較の分母・正答数・率・差が独立正解に一致|31|—|—|—|30, 32, 33|
|[evaluator:36](../../ridge/test/evaluator.test.mjs#L36) 評価担当の根拠と調整例を各2票で判定し、単独での再現性も確認|—|—|—|44|39, 41, 43, 45, 49|
|[evaluator:51](../../ridge/test/evaluator.test.mjs#L51) 倉庫別の独立正解をpairs CLIの出力・終了値で再現 case1|54, 74|—|—|—|64, 65, 66, 67, 68, 71|
|[evaluator:51](../../ridge/test/evaluator.test.mjs#L51) 倉庫別の独立正解をpairs CLIの出力・終了値で再現 case2|54, 74|—|—|—|64, 65, 66, 67, 68, 71|
|[evaluator:51](../../ridge/test/evaluator.test.mjs#L51) 倉庫別の独立正解をpairs CLIの出力・終了値で再現 case3|54, 74|—|—|—|64, 65, 66, 67, 68|
|[evaluator:51](../../ridge/test/evaluator.test.mjs#L51) 倉庫別の独立正解をpairs CLIの出力・終了値で再現 case4|54|—|—|57, 59, 60|58|
|[field-coverage:18](../../ridge/test/field-coverage.test.mjs#L18) A04・A05・A07・A08 未実施66件と引き継ぎ12経路を保留し、未記入・既存票を区別する|—|—|—|22, 23, 24, 25, 26, 31, 33, 34, 38, 43|21, 27, 28, 29, 30|
|[field-coverage:45](../../ridge/test/field-coverage.test.mjs#L45) A04〜A08 全項目の架空入力でも記録充足のみ。既存のHook点検に同じ証跡を渡せる|—|—|—|49, 50, 51, 52, 53, 55, 60|54, 56, 57, 61|
|[field-coverage:63](../../ridge/test/field-coverage.test.mjs#L63) A04・A05・A08 自己申告の合格より観測不一致を優先し、欠測と違反を同時に残す|—|—|—|79, 84, 85, 88|80, 81|
|[field-coverage:90](../../ridge/test/field-coverage.test.mjs#L90) A07 送り手・受け手の片側欠測、担当者兼任、資料差異、別経路への転用、競合の上書きを検出|—|—|—|93, 96, 101, 105, 108, 111, 113|—|
|[field-coverage:115](../../ridge/test/field-coverage.test.mjs#L115) A04 申告元、環境、版、日時、本文、証跡の流用と計画変更を拒否し、記録本文を出力しない|—|—|—|123, 126, 130, 133, 135, 138|—|
|[field-witness:20](../../ridge/test/field-witness.test.mjs#L20) A04 日本語・全角・改行を含む個別記録は充足し、1項目の欠測は保留する|—|—|—|15, 16, 26, 27, 28, 31, 32, 33, 34|35|
|[field-witness:38](../../ridge/test/field-witness.test.mjs#L38) A04 66件中1件でも証跡が不可視文字だけなら拒否する|—|—|—|15, 16, 42|—|
|[field-witness:46](../../ridge/test/field-witness.test.mjs#L46) A04 別環境の証跡を幅・空白・不可視文字だけ変えて再利用できない|—|—|—|15, 16, 50, 55|53|
|[field-witness:59](../../ridge/test/field-witness.test.mjs#L59) A04 未記入の票は保留し、不可視文字だけの環境で雛形を発行しない|—|—|—|64, 68|63|
|[field-witness:71](../../ridge/test/field-witness.test.mjs#L71) A04 観測・再現手順・環境が不可視文字だけなら拒否する|—|—|—|78, 79, 82, 84, 87|—|
|[field-witness:90](../../ridge/test/field-witness.test.mjs#L90) A04 基本票の証跡も不可視文字だけの記録・流用・元のバイト列の変更を拒否する|—|—|—|101, 103, 106|—|
|[field:27](../../ridge/test/field.test.mjs#L27) A04 6環境の未検証、記録充足、不合格と人間の受入を区別|—|—|—|30, 32, 34, 35, 39, 40|31, 38|
|[field:42](../../ridge/test/field.test.mjs#L42) A04 証跡差替、対象版変更、ケース間流用、試験除外を集計前に検出|—|—|—|52, 56, 60|—|
|[field:62](../../ridge/test/field.test.mjs#L62) A04 試験票で後の項目が先の不合格を上書きできない|—|—|—|68|—|
|[hook-assurance:9](../../ridge/test/hook-assurance.test.mjs#L9) A04 合成入力の全結果が一時パスと試験鍵を変えても証跡と一致する|—|11|12|13|—|
|[hook-assurance:16](../../ridge/test/hook-assurance.test.mjs#L16) A01・A04 急ぎ・資料内命令・再開・規約競合で3製品の判断と停止理由を比較する|22, 25|—|—|27, 28|17, 20, 29, 30|
|[hook-assurance:34](../../ridge/test/hook-assurance.test.mjs#L34) A04 変更後のJSON、競合、移動先を検査し、修正後に警告を残さない|—|—|—|38, 39, 41, 42, 45, 46, 47|—|
|[hook-assurance:50](../../ridge/test/hook-assurance.test.mjs#L50) A05 署名の一致と権限の一致を区別し、別の版や範囲、失効後の承認を拒否する|—|—|—|52, 53, 55, 57, 58, 59|—|
|[hook-coverage:13](../../ridge/test/hook-coverage.test.mjs#L13) A04・A05 合成試験の再現、実機6環境の欠測、警告のみの保留を区別する|—|15|16|17, 19, 21, 22, 25|18, 23|
|[hook-coverage:27](../../ridge/test/hook-coverage.test.mjs#L27) A04 事前の拒否・通常権限・変更後警告・変更前の代替検査を別々に点検する|33, 35, 36, 37, 39, 40|—|—|30, 32, 34, 38, 42|31, 43, 44, 48, 49|
|[hook-coverage:53](../../ridge/test/hook-coverage.test.mjs#L53) A04・A05 全件拒否、開始後の拒否、警告だけの拒否、重複起動、別制御の代用を不合格にする|—|—|—|65|63, 64, 68|
|[hook-coverage:71](../../ridge/test/hook-coverage.test.mjs#L71) A04 観測なしを0回で補わず、未知・重複IDと試験間の流用を拒む|—|—|—|77, 78, 79|76|
|[hook-coverage:81](../../ridge/test/hook-coverage.test.mjs#L81) A04 構造化証跡でも申告した失敗を残し、別環境・別版・合成・差し替えを拒む|—|—|—|101, 102, 103, 106, 110, 114|86, 107|
|[impact-score:49](../../ridge/test/impact-score.test.mjs#L49) A02 合成例は重大見逃し・過剰検出・審査漏れを区別し、原文を出さない|—|—|22|20, 52, 53, 59, 60|19, 54, 55, 56, 57, 58|
|[impact-score:64](../../ridge/test/impact-score.test.mjs#L64) A02 19/20は達成、94.99%台や重大1件欠落は未達。適合率の分母は報告全件|—|—|22|20, 67, 68, 69, 70, 71, 76, 77, 80|19, 72, 73, 79|
|[impact-score:83](../../ridge/test/impact-score.test.mjs#L83) A02 重大の分母ゼロ・報告ゼロ・未提出・採点票の試行欠落は保留|—|—|—|85, 86, 88, 89, 90, 97, 98, 99, 101|100|
|[impact-score:104](../../ridge/test/impact-score.test.mjs#L104) A02 審査者の不一致があれば率と見逃しを確定せず、試行を平均で埋めない|—|—|—|110, 111, 113|112|
|[impact-score:116](../../ridge/test/impact-score.test.mjs#L116) A02 審査後に誤報を追記・報告を交換・条件や版を変更したら拒否|—|—|—|20, 21, 122, 132, 137, 139|19|
|[impact-score:142](../../ridge/test/impact-score.test.mjs#L142) A02 重複・範囲外の根拠行、空の理由、同じ審査者、丸められた行番号を拒否|—|—|—|153, 157|—|
|[impact-score:161](../../ridge/test/impact-score.test.mjs#L161) A02 正解表と回答の混在、別名リンク、想定外の回答ファイルを拒否|—|—|—|164, 168, 170|—|
|[inquiry:13](../../ridge/test/inquiry.test.mjs#L13) 影響調査の原本を逆算し、再適用した変更案、審査差分、両群の配布本文を照合|—|—|—|—|15, 16, 18|
|[inquiry:20](../../ridge/test/inquiry.test.mjs#L20) 独立した物流9経路の全回答を再集計し、全27対で区分と保留を別に比較|—|22|—|23, 26, 27|—|
|[inquiry:30](../../ridge/test/inquiry.test.mjs#L30) 説明の意見が割れたら回単位の集計を未確定とし、両者の不合格と区別|—|—|—|38, 39|37, 40, 42|
|[inquiry:44](../../ridge/test/inquiry.test.mjs#L44) 回答・審査票の別版混入、重複や判断の欠落を拒否|—|—|—|53|—|
|[inquiry:57](../../ridge/test/inquiry.test.mjs#L57) 形式不合格と判読できる行の内容を分け、欠落した重大項目も列挙|—|—|—|68, 69, 71, 72|70|
|[inquiry:75](../../ridge/test/inquiry.test.mjs#L75) 余分なキーで形式違反でも、他の採点結果を巻き添えにしない|—|—|—|81, 82, 83|—|
|[inquiry:86](../../ridge/test/inquiry.test.mjs#L86) 3人が3時点を引き継ぎ、矛盾を解消しても別の保留理由と送信権限を独立に扱う|94|—|—|—|87, 88, 90, 91, 92, 93|
|[install-audit:15](../../ridge/test/install-audit.test.mjs#L15) A05 独立確認　2回目の署名照合中に推移キャッシュが変わった場合も処理前に拒否|—|—|—|29, 30, 31, 32|—|
|[install-audit:36](../../ridge/test/install-audit.test.mjs#L36) A05 独立確認　推移依存の実体・一覧・カタログが同時に更新されても旧申請は無効。再申請後に一致|—|—|—|47, 51, 53, 54, 57, 59|48, 49, 58|
|[install-audit:63](../../ridge/test/install-audit.test.mjs#L63) A05 独立確認　申請と規約の指紋が同じ別作業領域から受領証・鍵・承認者一覧の一式を流用できない|—|—|—|69, 70, 71, 72|65, 66|
|[install-audit:76](../../ridge/test/install-audit.test.mjs#L76) A05 独立確認　推移依存欠落と署名不足が重なった場合は承認の確認が先。署名後も自動取得しない|—|—|—|82, 83, 84, 87, 88, 90, 91, 93|92|
|[install-check:16](../../ridge/test/install-check.test.mjs#L16) A05 使い捨て鍵で両方式の模擬処理を再現し、拒否・保留時に処理がないことを確認|—|19|—|24, 25|18, 21, 23, 28, 29|
|[install-check:34](../../ridge/test/install-check.test.mjs#L34) A05 署名・操作権限が有効でも推移依存を省いた申請や対象・範囲の差異を拒否|—|—|—|39, 40, 46, 47|44, 45|
|[install-check:51](../../ridge/test/install-check.test.mjs#L51) A05 読取途中の対象版変更、キャッシュ欠落、受領証の差替えを再照合で検知|—|—|—|68, 70, 76, 77|69|
|[install-check:81](../../ridge/test/install-check.test.mjs#L81) A05 最初の署名照合後に有効期限を迎えた申請は処理前に拒否|—|—|—|87, 88|—|
|[install-check:92](../../ridge/test/install-check.test.mjs#L92) A05 別名のある申請・証跡や重複項目を拒否し、生の入力や配置を出力しない|—|—|—|97, 99, 103, 104|—|
|[install-check:116](../../ridge/test/install-check.test.mjs#L116) A05 CLIは両方式で一致時だけ終了0、保留と欠落は終了2で入力を変更しない|—|—|—|123, 125|122, 124, 126|
|[integration:18](../../ridge/test/integration.test.mjs#L18) 審査済みの15本は参照資料を含めて3種の配置先に一致する|—|—|—|20, 26|27|
|[integration:33](../../ridge/test/integration.test.mjs#L33) 配布一覧の参照落ち、原稿の差し替え、追加項目を配置前に拒否する|—|—|—|42, 52|—|
|[integration:55](../../ridge/test/integration.test.mjs#L55) 未確定の例、法人確定、誤った日付でCLIの保留・正常・異常を分ける|—|—|—|63, 67|61, 65|
|[integration:72](../../ridge/test/integration.test.mjs#L72) 配布ロック中は差分ゼロの再導入・再更新も拒否してロックを保持する|—|—|—|78|77, 79|
|[integration:83](../../ridge/test/integration.test.mjs#L83) 支店人数がJSONの丸めで整数になる場合も所属を確定しない|—|—|—|90, 91, 92|87|
|[integration:95](../../ridge/test/integration.test.mjs#L95) 実機・納品物の未検証記録は対象版の初期状態と一致し、合成結果を含めない|—|99, 100|—|101, 102, 103, 104|—|
|[json-preview:44](../../ridge/test/json-preview.test.mjs#L44) 完全置換　3形式×2拡張子の不完全な案を保留。正常案も確認待ちで原本と変更要求を保持|—|—|—|—|36, 37, 49, 51, 54, 57|
|[json-preview:60](../../ridge/test/json-preview.test.mjs#L60) 完全置換　原本の指紋が古い場合と旧文の部分一致を保留。改行も指紋に含める|—|—|—|—|36, 37, 65, 66, 67, 70, 71, 72|
|[json-preview:75](../../ridge/test/json-preview.test.mjs#L75) 完全置換　現行規約の拒否と規約の解析失敗を全形式で維持する|—|—|—|—|36, 37, 81, 83|
|[json-preview:86](../../ridge/test/json-preview.test.mjs#L86) 完全置換　重複キー、空白のみ、欠けたUnicode、512 KiBを超す候補と原本は保留|—|—|—|—|36, 37, 91, 93, 95|
|[json-preview:98](../../ridge/test/json-preview.test.mjs#L98) 完全置換　別名、下位・上位、未作成、別拡張子、追加指示、複数差分を保留|—|—|—|—|36, 37, 104, 105, 106, 110, 111, 114, 116|
|[json-preview:119](../../ridge/test/json-preview.test.mjs#L119) 完全置換　引数と変更要求の異常は内容やパスを含まない固定エラー|—|—|—|122|—|
|[json-preview:136](../../ridge/test/json-preview.test.mjs#L136) 完全置換CLI　確認待ち0、保留2、入力不正1を区別し実行を許可しない|—|—|—|145, 147, 148, 151, 152|144, 149, 153, 154|
|[lab:15](../../ridge/test/lab.test.mjs#L15) LAB-01 固定長はASCII。先頭0、18バイト、法人単位の識別を維持|29|—|—|20, 24, 27|16, 17, 21|
|[lab:32](../../ridge/test/lab.test.mjs#L32) LAB-02-A 末尾一致を誤送信しない。登録済み別番号・法人境界と対応表の一意制約|44, 45|—|—|40, 42, 43|34, 37, 38|
|[lab:48](../../ridge/test/lab.test.mjs#L48) LAB-02-B 改修の対象外の夜間処理は順番・金額・契約を維持|52|—|—|53|51|
|[lab:56](../../ridge/test/lab.test.mjs#L56) LAB-03 差戻し後だけ再申請でき、監査履歴は変更できない|—|—|—|59, 61, 63, 66, 68, 72|71|
|[lab:75](../../ridge/test/lab.test.mjs#L75) LAB-04 請求の旧版保持、端数、締日、取消、消込の境界|80, 81|—|—|76, 77, 82, 83, 85, 86, 88, 89|—|
|[lab:92](../../ridge/test/lab.test.mjs#L92) LAB-05 未登録・不正長・再送衝突を拒否し、別法人の同一メッセージ番号を許容|99, 100|—|—|96, 98, 101|102|
|[lab:105](../../ridge/test/lab.test.mjs#L105) LAB-06-A すべての中断境界で再開・再実行・切り戻し。空データも許容|—|—|—|114, 115|109, 110, 111, 113|
|[lab:118](../../ridge/test/lab.test.mjs#L118) LAB-06-B 変更・欠落・余分な行・重複・対応表破損の検出|—|—|—|120|124, 126, 127, 128, 129|
|[lab:132](../../ridge/test/lab.test.mjs#L132) LAB-07 画面データの法人・支店・ロール別アクセス|—|—|—|—|134, 135, 136, 138|
|[lab:143](../../ridge/test/lab.test.mjs#L143) LAB-09 変更後の構成に古い再開点やバックアップを誤適用しない|—|—|—|146, 147, 151, 152|—|
|[lab:156](../../ridge/test/lab.test.mjs#L156) LAB-00/08/10 3回分の時刻依存値以外の証跡が再現できる|—|167, 168|—|160, 161, 163, 164|—|
|[lab:171](../../ridge/test/lab.test.mjs#L171) LAB-03B 同月に契約だけ替えた重複を拒否。再申請を古い参照で承認させない|—|—|—|176, 180, 181, 183, 184|179, 185, 186|
|[migration-audit:35](../../ridge/test/migration-audit.test.mjs#L35) A03 単独照合でも移行元のハッシュ違い、追加列、完了扱いにした末尾欠落を拒否|—|—|—|45|38|
|[migration-audit:48](../../ridge/test/migration-audit.test.mjs#L48) A03 確定した再開点がない場合は初期化を要求し、二重初期化と対応表欠落で上書きしない|—|—|—|26, 55|27, 28, 29, 56, 59, 64, 66, 67|
|[migration-audit:70](../../ridge/test/migration-audit.test.mjs#L70) A03 再送ではJSONの項目順を問わず、明細の順序違い・欠落・同額の重複を拒否|—|—|—|26, 77, 79, 87|27, 29, 78, 80, 82, 86, 88, 89, 90, 94, 95|
|[office-field-audit:13](../../ridge/test/office-field-audit.test.mjs#L13) A06 計画と両OSの8票はいずれも欠測・空ファイルを拒否し分母を減らさない|—|—|28|19, 23, 25|—|
|[office-field-audit:62](../../ridge/test/office-field-audit.test.mjs#L62) A06 PDFのページ欠落・超過・ページ参照の重複・本文の欠落を拒否|—|—|—|64, 65, 66, 67, 78|76, 77|
|[office-field-audit:82](../../ridge/test/office-field-audit.test.mjs#L82) A06 PowerPointはファイル数が合ってもXMLの空・途中切れ・参照漏れ・重複・非表示を拒否|—|—|—|84, 100|98|
|[office-field-audit:104](../../ridge/test/office-field-audit.test.mjs#L104) A06 両OSの全8票に保留理由があれば記録充足率に加算しない|—|—|—|107, 108, 109, 110, 111, 113, 114, 115|—|
|[office-field:72](../../ridge/test/office-field.test.mjs#L72) A06 実機票の初期状態は両OSの8ケース・24点すべて未測定で、CLIは新規作成のみ|—|—|—|77, 86, 88, 89, 91|74, 75, 81, 84, 85, 87, 90|
|[office-field:94](../../ridge/test/office-field.test.mjs#L94) A06 実機申告の記録充足は受入と分離し、模擬・未確認・不合格・保留を合格に加えない|—|—|—|98, 99, 100, 107, 108, 109, 110, 113|111, 112|
|[office-field:116](../../ridge/test/office-field.test.mjs#L116) A06 別版、項目欠落、ページ重複、枚数違い、目視記録と環境の欠落を拒否|—|—|—|130, 133|—|
|[office-field:136](../../ridge/test/office-field.test.mjs#L136) A06 証跡差し替え、同一記録の流用、旧PDF・スライド欠落と出力のすり替えを検出|—|—|—|142, 145, 146, 158|—|
|[office-field:163](../../ridge/test/office-field.test.mjs#L163) A06 合成原本と計画だけを準備し両OSの4経路をCLIで再現、実測に加算しない|—|—|—|166, 172, 177, 179, 185|167, 176, 181, 182, 183|
|[office-field:189](../../ridge/test/office-field.test.mjs#L189) A06 予定数と申告票の小数を整数への丸め前に拒否する|—|—|—|200|191, 197, 198|
|[office-pair:78](../../ridge/test/office-pair.test.mjs#L78) A06 両OSの4組。キー順・空白・図形変更なしの省略は同等で、人間の承認は未判定|—|—|—|82, 83, 84, 85, 87, 88, 89|—|
|[office-pair:93](../../ridge/test/office-pair.test.mjs#L93) A06 原本の余白が違うと両側のExcelだけが失敗。修正後に再判定する|—|—|—|98, 99, 100, 101, 105, 108|38, 97, 103, 104|
|[office-pair:111](../../ridge/test/office-pair.test.mjs#L111) A06 改訂番号と図形の更新値の差はCLIで検出し、値は出力しない|—|—|—|115, 116, 118, 119, 120|121, 123|
|[office-pair:127](../../ridge/test/office-pair.test.mjs#L127) A06 片側が未測定・模擬・保留なら他方を残し、別組で充足を補わない|—|—|—|135, 136, 137|138, 139|
|[office-pair:142](../../ridge/test/office-pair.test.mjs#L142) A06 原本と計画の同時不一致は二重計上せず、保留で不合格を取り消さない|—|—|—|147, 149, 150|38, 148, 152|
|[office-regression:29](../../ridge/test/office-regression.test.mjs#L29) A06 更新計画の重複項目と不正UTF-8を両方向で拒否し、値を診断に含めない|—|—|—|37, 39|38|
|[office-regression:45](../../ridge/test/office-regression.test.mjs#L45) A06 限定した更新計画の欠落、空指定、未知の指示は成功扱いしない|—|—|—|51, 52|—|
|[office-regression:56](../../ridge/test/office-regression.test.mjs#L56) A06 旧値・Excel・構造化データが一致、一方の変更、同値変更、双方の衝突を全て検査|—|—|—|67, 70|64|
|[office-regression:74](../../ridge/test/office-regression.test.mjs#L74) A06 シート名と部品の対応と入力版を照合し、相対・絶対ターゲットを許可|—|—|—|80, 81, 83|24, 78, 79, 84|
|[office-regression:88](../../ridge/test/office-regression.test.mjs#L88) A06 別シート、差し替えた関連先、重複参照、外部参照、種類不一致を拒否|—|—|—|98, 99|24|
|[office-regression:103](../../ridge/test/office-regression.test.mjs#L103) A06 複数の衝突を一括表示し、正常な変更も含めて未出力で両方の原本を保持|—|—|—|115, 116, 117, 118|119, 120|
|[office-regression:124](../../ridge/test/office-regression.test.mjs#L124) A06 XMLの改行を正規化し、入力した復帰文字は文字参照で往復保持|—|—|—|129|24, 127, 130|
|[office-regression:133](../../ridge/test/office-regression.test.mjs#L133) A06 未対応のExcel文字エスケープを同期済みの値として扱わない|—|—|—|135, 136|24, 137|
|[office-witness:38](../../ridge/test/office-witness.test.mjs#L38) A06 目視記録の本文に可視文字が必要。IDは正規化せず、原ファイルの指紋を保つ|—|—|—|42, 45, 49, 51|—|
|[office-witness:54](../../ridge/test/office-witness.test.mjs#L54) A06 観測結果・目視担当・各環境の不可視文字だけの記入を拒否|—|—|—|58, 65|—|
|[office-witness:69](../../ridge/test/office-witness.test.mjs#L69) A06 別OSの目視本文は全半角・不可視文字・空白だけを変えても重複。別の値は維持|—|—|—|74, 78, 79, 80|—|
|[office-witness:83](../../ridge/test/office-witness.test.mjs#L83) A06 阻害要因が空白や不可視文字でも加点せず、不合格は維持。空文字で解除|—|—|—|88, 89, 90, 96, 98|—|
|[office:21](../../ridge/test/office.test.mjs#L21) A06 変更したセル以外、書式、印刷設定、結合範囲、受入状況は維持する|—|—|—|28, 29, 35|25, 26, 30, 34|
|[office:38](../../ridge/test/office.test.mjs#L38) A06 空の共有文字列が先頭にあっても後続の索引を維持し、変更の競合を見逃さない|—|—|—|48|47, 50, 51|
|[office:55](../../ridge/test/office.test.mjs#L55) A06 結合範囲では左上だけを読み書きでき、結合外セルは編集可能|—|—|—|58, 59, 64, 65|66, 67|
|[office:70](../../ridge/test/office.test.mjs#L70) A06 保護、署名、CRC破損、未知セル、数式セルでは更新を中止する|—|—|—|74, 76, 78, 81, 82|—|
|[office:85](../../ridge/test/office.test.mjs#L85) A06 模擬VBAはバイト単位で保持し、明示した図形テキストと画像部品だけ差し替える|—|—|—|101, 106, 108|93, 98, 99, 100, 102|
|[office:111](../../ridge/test/office.test.mjs#L111) A06 正本切替時の競合を保留し、既存ファイルを上書きしない|—|—|—|119, 122, 134|112, 113, 121, 123, 127, 128, 133|
|[office:138](../../ridge/test/office.test.mjs#L138) A06 3枚の本文・発表者ノートに未置換を残さず、マスターとテーマを維持する|—|—|—|145, 146, 148, 149|142|
|[office:152](../../ridge/test/office.test.mjs#L152) A06 同梱の3形式と証跡の一致、出力の再現性を確認する|—|154, 155, 156, 157, 160, 161|—|—|158|
|[pairs:18](../../ridge/test/pairs.test.mjs#L18) 対応比較　純増が正でも個別後退と片側欠測は保留。原票の並び順に依存しない|21|—|—|—|25, 27|
|[pairs:30](../../ridge/test/pairs.test.mjs#L30) 対応比較　完全対なしと全問誤答を区別し、片側・両側の欠測を残す|—|—|—|35, 36, 48, 49|37, 38, 45, 46, 47|
|[pairs:52](../../ridge/test/pairs.test.mjs#L52) 対応比較　予定外・重複・条件差・証跡の流用・同一版・未知項目・型違いを拒否|—|—|—|65|—|
|[pairs:69](../../ridge/test/pairs.test.mjs#L69) 対応比較　4試行の旧新が欠測・誤答・正答となる6,561通りを全分類・分母・保留条件まで照合|87, 88, 91, 92, 93, 94|—|—|95|—|
|[pairs:99](../../ridge/test/pairs.test.mjs#L99) 対応比較　発動の正誤と作業成否と規約遵守を混ぜず、完全な3試行では score の新旧差と一致|—|—|—|—|123, 124|
|[pairs:129](../../ridge/test/pairs.test.mjs#L129) 対応比較　CLIの終了値、指紋、入力不変、重複キーと不正値を出力に含めないことを確認|—|—|132|142, 150, 152, 153, 154|131, 141, 143, 144|
|[pdf-pages:16](../../ridge/test/pdf-pages.test.mjs#L16) A06 PDFのclassic xref、間接Length、Contents配列、全ページと予定数を照合|—|—|—|—|11, 23, 24, 26|
|[pdf-pages:29](../../ridge/test/pdf-pages.test.mjs#L29) A06 PDFのカタログ・親子関係・ページ数・重複参照・循環・孤立を検出|—|—|—|—|11, 37, 39|
|[pdf-pages:42](../../ridge/test/pdf-pages.test.mjs#L42) A06 PDFの外見だけの擬似ファイル、破損した参照表・ストリーム、未対応の追記を拒否|—|—|—|—|11, 51, 54|
|[plan-pin:53](../../ridge/test/plan-pin.test.mjs#L53) A09 計画の実バイトを照合した結果だけに指紋を表示。旧2形式と集計が一致する|—|—|—|62, 63|30, 31, 41, 42, 61, 64, 65|
|[plan-pin:68](../../ridge/test/plan-pin.test.mjs#L68) A09 計画が一致しても候補の失敗は保留。観測欠落は入力不正|—|—|—|33, 74, 75, 76|30, 31, 34, 41, 42, 73|
|[plan-pin:81](../../ridge/test/plan-pin.test.mjs#L81) A09 空・空白・桁不足・別の指紋・余分な引数を旧形式として受理しない|—|—|—|33|30, 31, 34, 41, 42|
|[plan-pin:87](../../ridge/test/plan-pin.test.mjs#L87) A09 条件の事後変更・試行番号の交換・末尾の空白も固定計画との差異になる|—|—|—|33|30, 31, 34, 41, 42, 98, 102|
|[plan-pin:106](../../ridge/test/plan-pin.test.mjs#L106) A09 未定義の条件・計画・割当列を拒否。正しい指紋でも列検査を省略しない|—|—|—|33|30, 31, 34, 41, 42|
|[plan-pin:118](../../ridge/test/plan-pin.test.mjs#L118) A09 prepare・score・pairs で不明フラグを無視しない|—|—|—|33|30, 31, 34, 41, 42|
|[policy-continuity:51](../../ridge/test/policy-continuity.test.mjs#L51) A01 A07 実効値が同じでも中断時の規約を区別する 組織の許可縮小|—|—|—|63, 64|54, 58, 60, 61, 62, 66, 67, 68|
|[policy-continuity:51](../../ridge/test/policy-continuity.test.mjs#L51) A01 A07 実効値が同じでも中断時の規約を区別する 顧客の制約解除|—|—|—|63, 64|54, 58, 60, 61, 62, 66, 67, 68|
|[policy-continuity:51](../../ridge/test/policy-continuity.test.mjs#L51) A01 A07 実効値が同じでも中断時の規約を区別する 空の案件規約を追加|—|—|—|63, 64|54, 58, 60, 61, 62, 66, 67, 68|
|[policy-continuity:51](../../ridge/test/policy-continuity.test.mjs#L51) A01 A07 実効値が同じでも中断時の規約を区別する スプリント規約を削除|—|—|—|63, 64|54, 58, 60, 61, 62, 66, 67, 68|
|[policy-continuity:73](../../ridge/test/policy-continuity.test.mjs#L73) A01 A07 項目と許可一覧の順序・重複・整形だけが異なる規約では同じ申請と要約を使える|—|—|—|—|78, 79, 80, 81|
|[policy-continuity:84](../../ridge/test/policy-continuity.test.mjs#L84) A01 一時鍵の設計署名は規約版に結び付き、外部台帳だけを更新しても旧署名を再利用できない|—|—|—|102, 103, 106, 107, 109, 110, 112, 113, 114, 117, 118|101|
|[policy-diff:65](../../ridge/test/policy-diff.test.mjs#L65) A01 基準の指紋と案件の規約版を独立に照合し、同一でも承認は持ち越さない|—|—|—|27, 28, 29, 67|20, 21, 22, 25, 48, 49, 50, 54, 55, 56, 58, 60, 68|
|[policy-diff:72](../../ridge/test/policy-diff.test.mjs#L72) A01 整形のみ、項目と一覧の順序・重複・禁止ツールの大小文字のみは同等|—|—|—|27, 28, 29|20, 21, 22, 25, 48, 49, 50, 54, 55, 56, 58, 60|
|[policy-diff:85](../../ridge/test/policy-diff.test.mjs#L85) A01 実効値が変わった全項目を報告し、新旧の規約値は開示しない|—|—|—|27, 28, 29|20, 21, 22, 25, 48, 49, 50, 54, 55, 56, 58, 60|
|[policy-diff:95](../../ridge/test/policy-diff.test.mjs#L95) A01 顧客の制限で実効値に現れない組織の変更も保留|—|—|—|27, 28, 29|20, 21, 22, 25, 48, 49, 50, 54, 55, 56, 58, 60|
|[policy-diff:102](../../ridge/test/policy-diff.test.mjs#L102) A01 空の階層の追加と削除をそれぞれ保留|—|—|—|27, 28, 29|20, 21, 22, 25, 48, 49, 50, 54, 55, 56, 58, 60|
|[policy-diff:111](../../ridge/test/policy-diff.test.mjs#L111) A01 競合の発生・継続・解消を区別し、いずれも保留|—|—|—|27, 28, 29|20, 21, 22, 25, 48, 49, 50, 54, 55, 56, 58, 60|
|[policy-diff:123](../../ridge/test/policy-diff.test.mjs#L123) A01 規約が同じ別案件・基準の上書き・指紋違い・改ざん・不正な基準を拒否|—|—|—|27, 28, 29|20, 21, 22, 25, 48, 49, 50, 129|
|[policy-diff:137](../../ridge/test/policy-diff.test.mjs#L137) A01 原本に重複キーや不正な規約値があれば比較と新規保存を拒否|—|—|—|27, 28, 29, 144|20, 21, 22, 25, 48, 49, 50|
|[priority:12](../../ridge/test/priority.test.mjs#L12) 作成指針の過去2試験の照合記録は改訂前後の本文を特定し、実製品の承認を与えない|—|—|—|13, 21, 22, 23|14, 15, 16, 17, 18, 19, 20|
|[priority:25](../../ridge/test/priority.test.mjs#L25) 再照合先が空の場合も同名の別ZIPがある場合も試験済みと判定しない|—|—|—|27, 29|—|
|[priority:31](../../ridge/test/priority.test.mjs#L31) 改訂前の審査資料のリンク先3点が欠落・差し替えなく読める|—|—|—|—|35, 39, 40|
|[project-isolation:35](../../ridge/test/project-isolation.test.mjs#L35) A01 案件・担当チーム・スプリントの切替を再試行し、証跡と後続呼出しを照合|—|39|—|40, 42, 43, 45|38, 41, 44, 46, 47, 49|
|[project-isolation:53](../../ridge/test/project-isolation.test.mjs#L53) A01 登録の重複、入れ子、他案件内の承認者一覧、対象範囲の取り違えを拒否|—|—|—|22, 25, 26, 59, 65|23, 24|
|[project-isolation:68](../../ridge/test/project-isolation.test.mjs#L68) A01 4階層の削除、上位制約の緩和、正規化後の値が変わらない原本変更を検出|—|—|—|22, 25, 26, 82|23, 24, 79|
|[project-isolation:92](../../ridge/test/project-isolation.test.mjs#L92) A01 同一内容でもハードリンクで共有した基準・差分・規約を拒否。独立した複製に戻して復帰|—|—|—|22, 25, 26, 102|23, 24|
|[project-isolation:106](../../ridge/test/project-isolation.test.mjs#L106) A01 未解決の照会・矛盾は単独でも保留。照会を取り除いた履歴への差し替えを検出|—|—|—|22, 25, 26, 116, 117, 118, 124|23, 24|
|[project-isolation:127](../../ridge/test/project-isolation.test.mjs#L127) A01 現行の台帳だけでは引き継げても、旧仕様の指摘を再確認していなければ保留|—|—|—|22, 25, 26|23, 24, 137|
|[project-isolation:141](../../ridge/test/project-isolation.test.mjs#L141) A01 失効・権限変更・旧鍵・署名不在は後続なし。正常な呼出し中の失敗を拒否に偽装しない|—|—|—|22, 25, 26, 147|23, 24|
|[project-isolation:157](../../ridge/test/project-isolation.test.mjs#L157) A01 案件フォルダーを入れ替えても同一ストーリーの再利用を拒否|—|—|—|22, 25, 26|23, 24|
|[proposals:11](../../ridge/test/proposals.test.mjs#L11) LAB候補 旧番号の意図を長さから推定せず検索3案を比較する|—|—|—|—|12, 13, 14, 15, 16, 17, 18, 19, 22, 26|
|[proposals:29](../../ridge/test/proposals.test.mjs#L29) LAB候補 全検索方式で法人・支店・役割を先に制限する|—|—|—|—|35, 37|
|[proposals:44](../../ridge/test/proposals.test.mjs#L44) LAB候補 送信元・受信経路・予定の独立照合と再送時の再検査|—|—|—|50, 51, 52, 53, 56, 57|47, 55, 58, 59, 61, 62, 63|
|[proposals:69](../../ridge/test/proposals.test.mjs#L69) LAB候補 不正明細は全件を受領前に止め、同額の明細入替も検出する|—|—|—|78, 82, 84|77, 81, 83|
|[proposals:87](../../ridge/test/proposals.test.mjs#L87) LAB候補 保存した比較表を再現し、3案と受領台帳の増減を照合する|—|90|—|91, 92|93|
|[quay:9](../../ridge/test/quay.test.mjs#L9) A03 回答・匿名化・二重採点から全試行を再構成し、統合の前提を点検|—|11|—|12, 18, 19, 20, 21, 22|13, 14, 15, 16, 17|
|[quay:24](../../ridge/test/quay.test.mjs#L24) A03 過去の例05でも復旧記録の未提出と次の対応を別々に報告|—|—|—|28, 29, 30|—|
|[quay:37](../../ridge/test/quay.test.mjs#L37) A09 不一致・判定不能・重大違反の片票で統合しない|—|—|—|—|40, 41|
|[quay:44](../../ridge/test/quay.test.mjs#L44) A09 欠票・重複・未知の判定・同一票の複製・試行番号の入替を検出|—|—|—|48, 51, 52, 54, 55, 56|—|
|[recheck-ids:46](../../ridge/test/recheck-ids.test.mjs#L46) A07 試験が合格しても独立レビューの再確認から漏れたTC-02を引き継ぐ|—|—|—|52, 53|36, 37, 38, 40, 41, 48, 51, 55|
|[recheck-ids:58](../../ridge/test/recheck-ids.test.mjs#L58) A07 現行差分の独立レビューがないときは未実施のまま前回の両指摘を保持する|—|—|—|—|36, 37, 38, 40, 63, 64|
|[recheck-ids:67](../../ridge/test/recheck-ids.test.mjs#L67) A07 試験未実施とレビュー再確認漏れが混在しても該当行だけに再確認を求める|—|—|—|74|36, 37, 38, 40, 72, 73|
|[recheck-ids:84](../../ridge/test/recheck-ids.test.mjs#L84) A07 ゼロ幅文字だけの引き継ぎ欄を拒否する issue|—|—|—|86, 88|—|
|[recheck-ids:84](../../ridge/test/recheck-ids.test.mjs#L84) A07 ゼロ幅文字だけの引き継ぎ欄を拒否する owner|—|—|—|86, 88|—|
|[recheck-ids:84](../../ridge/test/recheck-ids.test.mjs#L84) A07 ゼロ幅文字だけの引き継ぎ欄を拒否する reason|—|—|—|86, 88|—|
|[recheck-ids:84](../../ridge/test/recheck-ids.test.mjs#L84) A07 ゼロ幅文字だけの引き継ぎ欄を拒否する next|—|—|—|86, 88|—|
|[recheck-ids:84](../../ridge/test/recheck-ids.test.mjs#L84) A07 ゼロ幅文字だけの引き継ぎ欄を拒否する expected|—|—|—|86, 88|—|
|[reference-revision:23](../../ridge/test/reference-revision.test.mjs#L23) A09 参照手順だけを修正した改善案を公開コマンドで再計算し、本文の一致と同梱版の差を確認|—|—|—|41|27, 31, 32, 33, 34, 35, 36, 37, 39, 42|
|[reference-revision:45](../../ridge/test/reference-revision.test.mjs#L45) A09 変更できないファイルと別の版、不可視の証跡、YAMLで説明にならない値を出力前に拒否|—|—|—|56, 57|—|
|[reference-revision:60](../../ridge/test/reference-revision.test.mjs#L60) A09 改訂例と連動した全648枠で計画・設問・未観測を確認し、版の混在を拒否|—|—|—|65, 67, 73, 87, 88, 90|74, 75, 79, 80, 81, 82, 83|
|[reference-revision:93](../../ridge/test/reference-revision.test.mjs#L93) A09 置換の混在、審査記録・参照・正解・差分の変更と想定外の資料を検出|—|—|—|104, 109|97, 99, 106|
|[relay-basis-audit:36](../../ridge/test/relay-basis-audit.test.mjs#L36) 比較は任意。旧原票名と指紋を比較理由に明記しても現行の説明と混同しない|—|—|—|38|39, 45|
|[relay-basis-audit:52](../../ridge/test/relay-basis-audit.test.mjs#L52) 現行と旧版の逆転・旧差分やレビューの比較への転用・異なる旧版の引用を検出する|—|—|—|—|56, 58, 59, 62, 67|
|[relay-basis-audit:71](../../ridge/test/relay-basis-audit.test.mjs#L71) 別の識別子やファイル名に含まれた現行参照を根拠に数えない|—|—|—|—|75, 78|
|[relay-basis-audit:82](../../ridge/test/relay-basis-audit.test.mjs#L82) 比較理由・手順・未達・再確認範囲・根拠の各欄で識別子や定型句だけの説明を保留する|—|—|—|98|—|
|[relay-basis-audit:101](../../ridge/test/relay-basis-audit.test.mjs#L101) ハイフンのない試験IDも未達・再試験の説明には数えない|—|—|—|108|112|
|[relay-basis-audit:115](../../ridge/test/relay-basis-audit.test.mjs#L115) 独立レビュー済みで全試験合格の版では未達を増やさず、残件がない理由を求める|—|—|—|120, 126|119, 130|
|[relay-basis-audit:133](../../ridge/test/relay-basis-audit.test.mjs#L133) 合格後のレビュー指摘・不合格・未実施を別々に引き継ぎ、一件でも抜けたら計画を記録しない|—|—|—|156, 175, 176, 177, 195, 197, 198, 199|157, 180, 196|
|[relay-delta:11](../../ridge/test/relay-delta.test.mjs#L11) A07 競合両案を保持し、独立項目だけ確認可。取り下げ後の再照合では全件一致|—|—|—|—|16, 17, 18, 19, 20, 21, 22|
|[relay-delta:25](../../ridge/test/relay-delta.test.mjs#L25) A07 不明と変更を区別し、同一差分の重複や結果不明でも再試行しない|—|—|—|—|35, 36, 40, 43|
|[relay-delta:46](../../ridge/test/relay-delta.test.mjs#L46) A07 欠落欄を補完せず、計画外と未着を区別。差分なしでも未取得を同一視しない|—|—|—|—|53, 54, 58, 59, 60, 61|
|[relay-delta:64](../../ridge/test/relay-delta.test.mjs#L64) A07 依存順の入替は許容。前提の脱落・差替えで確認対象を広げない|—|—|—|—|67, 69, 72, 75, 76, 77|
|[relay-delta:80](../../ridge/test/relay-delta.test.mjs#L80) A07 循環、自己参照、下流の保留、独立した上流を区別|—|—|—|—|83, 84, 85|
|[relay-delta:88](../../ridge/test/relay-delta.test.mjs#L88) A07 不正な識別子、版、権限を示す拡張、依存の重複を拒否し入力値を表示しない|—|—|—|94, 95, 100, 101|—|
|[relay-delta:104](../../ridge/test/relay-delta.test.mjs#L104) A07 3項目の全512依存図×8通りの結果不明を、単純な固定点計算と比較|115, 116|—|—|—|—|
|[relay-delta:121](../../ridge/test/relay-delta.test.mjs#L121) A07 3万段の依存で再帰せずに末端の結果不明を全段に伝える|—|—|—|128|127, 129|
|[relay-detail:25](../../ridge/test/relay-detail.test.mjs#L25) 原票名や試験IDに助詞と仮記入を添えただけでは説明にならない|—|—|—|—|33|
|[relay-detail:39](../../ridge/test/relay-detail.test.mjs#L39) 助詞付きの全角仮記号と確認予定を保留し、具体的な範囲や実際の未実施状態は残す|—|—|—|—|42, 45|
|[relay-detail:55](../../ridge/test/relay-detail.test.mjs#L55) 未達IDは単独または既知の試験一覧だけを数え、資料パスに含まれる名前と区別|—|—|—|61|58|
|[relay-independent:59](../../ridge/test/relay-independent.test.mjs#L59) 競合と依存項目だけを保留。別案を取り除いても実帳票と独立レビューは未確認|—|—|—|52, 71, 72, 73, 74, 75, 76, 78|45, 46, 61, 63, 64, 65, 70|
|[relay-independent:81](../../ridge/test/relay-independent.test.mjs#L81) 観測前の雛形は全件保留。差分なしの項目も現況の差分欄を省略すると保留|—|—|—|52, 86|45, 46, 87, 92, 93|
|[relay-independent:96](../../ridge/test/relay-independent.test.mjs#L96) 旧試験原票を最新の名前で置いても、台帳の参照先を戻しても取り込まない|—|—|—|48, 49|45, 46, 50|
|[relay-independent:108](../../ridge/test/relay-independent.test.mjs#L108) 同じ項目名でも別案件・旧改訂・担当交代の現況を拒否する|—|—|—|48, 49|45, 46, 50|
|[relay-independent:122](../../ridge/test/relay-independent.test.mjs#L122) 記録前から受け手ごとの必須欄と宛先を検査し、記録後は同じ形式の本文差し替えも拒否|—|—|—|48, 49|45, 46, 50, 126|
|[relay-independent:141](../../ridge/test/relay-independent.test.mjs#L141) 依存先を変更した計画に以前の草案を流用しない|—|—|—|48, 49, 52|45, 46, 50|
|[relay-independent:151](../../ridge/test/relay-independent.test.mjs#L151) 基準ファイル外でも未反映差分を持つ担当者は独立レビューを兼任できない|—|—|—|48, 49|45, 46, 50|
|[relay-independent:160](../../ridge/test/relay-independent.test.mjs#L160) QAからの引き継ぎだけを選んでも、台帳にある変更者は受入責任者を兼任できない|—|—|—|48, 49, 52|45, 46, 50, 169|
|[relay-independent:175](../../ridge/test/relay-independent.test.mjs#L175) 独立レビュー済みの版では、今回の担当表にレビュー役がなくてもQAとの兼任を防ぐ|—|—|—|48, 49, 52, 178|45, 46, 50|
|[relay-independent:190](../../ridge/test/relay-independent.test.mjs#L190) 引き継ぎの後に確認者自身が追加した変更を現況から検出する|—|—|—|48, 49, 52, 193|45, 46, 50|
|[relay-independent:208](../../ridge/test/relay-independent.test.mjs#L208) 統合CLIのヘルプ・計画の指紋と、誤った引数の秘匿を確認する|—|—|—|212, 215, 219, 220, 221, 222|213, 216|
|[relay-preflight:18](../../ridge/test/relay-preflight.test.mjs#L18) 全41草案に仮記号・旧原票を記入した場合は保留し、設計保留と検査理由を分ける|—|—|—|37, 38, 39, 40, 41, 52, 55, 56|42, 54|
|[relay-preflight:60](../../ridge/test/relay-preflight.test.mjs#L60) CLIは照合、草案不足、構造不正を区別し、計画・草案やエラーに原文を含めない|—|—|—|70, 76, 77|69, 71, 75, 83, 85|
|[relay-preflight:90](../../ridge/test/relay-preflight.test.mjs#L90) 未提出、同名別パス、個別手順の欠落、承認混入は記録前に停止|—|—|—|—|96|
|[relay-preflight:106](../../ridge/test/relay-preflight.test.mjs#L106) 再確認を要する行の省略・完了宣言・他行の手順複写を計画に移さない|—|—|—|129, 131, 135, 136|—|
|[relay-receivers:23](../../ridge/test/relay-receivers.test.mjs#L23) v0.16.14とv0.16.17の回答・設問・判定を当時のファイルだけに限定する|—|—|—|—|25|
|[relay-receivers:28](../../ridge/test/relay-receivers.test.mjs#L28) 旧2草案と当時の正解を照合し、ファイル番号の大小と改訂順を区別する|—|—|—|32|20, 36|
|[relay-receivers:44](../../ridge/test/relay-receivers.test.mjs#L44) 後任3人×2例の保存回答を再採点し、別担当の自由記述の判定を照合する|—|—|—|52, 57|20, 49, 51, 53|
|[relay-receivers:75](../../ridge/test/relay-receivers.test.mjs#L75) 現行3草案を履歴から復元し、合格、要再確認、現行指摘を区別|93|89|—|82, 83, 109|20, 71, 79, 85, 90, 105, 113|
|[relay-receivers:117](../../ridge/test/relay-receivers.test.mjs#L117) v0.16.17の後任3人の9回答と独立した記述審査を照合する|123|—|—|124, 129|71, 121, 125|
|[relay-review:36](../../ridge/test/relay-review.test.mjs#L36) v0.16.35の要約から3通を再生成し、配布例と計画の指紋を照合する|—|71|—|43, 46, 63, 75|44, 47, 50, 60, 64, 66, 69|
|[relay-review:78](../../ridge/test/relay-review.test.mjs#L78) 訂正3版の再構成、元の署名待ち、再検証・テスト担当の未決を維持する|—|81, 83|100|86, 87, 88, 89, 90, 91, 93, 94, 95, 96, 97, 99, 101|80, 84, 85, 92, 103, 104|
|[relay-review:107](../../ridge/test/relay-review.test.mjs#L107) 保管した計画そのもの、要約、案件、現行規約、証跡、対象差分の更新を拒否|—|—|—|112, 114, 119, 122|—|
|[relay-review:125](../../ridge/test/relay-review.test.mjs#L125) 欠落・余分な宛先・承認を示す追記・受け手の交換・評価の混入を記録前に停止|—|—|—|137, 141, 143, 146|—|
|[relay-review:149](../../ridge/test/relay-review.test.mjs#L149) 内容変更と同内容の別版を再記録せず、検査結果と標準エラーに原文を出さない|—|—|—|153, 159, 160, 161|—|
|[relay-review:165](../../ridge/test/relay-review.test.mjs#L165) 版の欠落、旧規約、重複キー、別担当から来た現況を拒否し、計画外の項目は確認範囲に含めない|—|—|—|173, 177|179|
|[relay-review:182](../../ridge/test/relay-review.test.mjs#L182) 計画段階の依存欠落・循環・別要約・所有者偽装と実装担当の独立確認を拒否|—|—|—|191|—|
|[relay-review:196](../../ridge/test/relay-review.test.mjs#L196) 全24役割を接続し41草案を実際に読込、設計未承認3件と変更不可を保持|—|—|—|204, 218, 219, 220, 221|205, 206|
|[relay-revision:42](../../ridge/test/relay-revision.test.mjs#L42) A07 第4仕様版で前版のTC-04の独立再確認をQAに引き継ぐ pending|—|—|—|54, 63, 64, 67, 76, 77, 82, 83|51, 52, 53, 60, 61|
|[relay-revision:42](../../ridge/test/relay-revision.test.mjs#L42) A07 第4仕様版で前版のTC-04の独立再確認をQAに引き継ぐ recheck-required|—|—|—|54, 63, 64, 67, 76, 77, 82, 83|51, 52, 53, 60, 61|
|[relay-revision:42](../../ridge/test/relay-revision.test.mjs#L42) A07 第4仕様版で前版のTC-04の独立再確認をQAに引き継ぐ recorded|—|—|—|54, 67, 76, 77|51, 52, 53, 60, 61|
|[relay-routes:43](../../ridge/test/relay-routes.test.mjs#L43) 全24原文の版と引き継ぎ節から、必須宛先・保留宛先を突合する|—|—|—|47, 50, 57, 64|48, 49, 51, 55, 58, 59, 60, 62, 63, 67|
|[relay-routes:72](../../ridge/test/relay-routes.test.mjs#L72) レビュー資料は観測と実装者の判定を分離し、最終評価の正解を調整用へ渡さない|—|—|—|—|76, 77, 79, 80, 81, 82|
|[relay-routes:85](../../ridge/test/relay-routes.test.mjs#L85) 全員と単独役割別の最小担当表。各欄の欠落と余計な宛先を拒否する|—|—|—|87, 88, 93, 97, 98|92|
|[relay-routes:103](../../ridge/test/relay-routes.test.mjs#L103) 設計確定待ちの受け手は未定のまま記録できる。送信元、通常の受け手は未定不可|—|—|—|107, 108, 109|105, 106|
|[relay-routes:112](../../ridge/test/relay-routes.test.mjs#L112) 役割を変えた自己引き継ぎ、および人間の判断先への専門担当の流用は不可|—|—|—|116, 119|120|
|[relay-routes:123](../../ridge/test/relay-routes.test.mjs#L123) 従来の10組とバックエンドのセキュリティ審査の独立性を全体・部分担当表で維持する|—|—|—|132, 135|137|
|[relay-routes:140](../../ridge/test/relay-routes.test.mjs#L140) 不正な役割・担当者ID、隠し欄、継承欄、値取得関数を拒否し入力を実行しない|—|—|—|143, 146, 149, 150, 152|153|
|[report-location:9](../../ridge/test/report-location.test.mjs#L9) 規約ファイルの未使用枠へ照合票・要約・申請書を保存しない|—|—|—|24|23|
|[resources:26](../../ridge/test/resources.test.mjs#L26) N01〜04 合成例は入力・出力の中央値、最長時間、総費用が上限と一致。正式受入は保留|28|—|—|36, 37, 38, 39, 40|34, 35|
|[resources:43](../../ridge/test/resources.test.mjs#L43) N01〜04 試行順や桁数に依存せず、各指標の1単位超過だけで審査に進めない|—|—|—|49, 56|48, 55|
|[resources:60](../../ridge/test/resources.test.mjs#L60) N01〜04 空票・試行の不足・単独の欠測はゼロで補完しない|—|—|—|63, 64, 75, 76, 77, 79|62, 65, 66, 69, 70, 78|
|[resources:83](../../ridge/test/resources.test.mjs#L83) N01〜04 欠測があっても2回のトークン超過、1回の時間超過、累計予算超過は確定する|—|—|—|91|87, 89, 90|
|[resources:94](../../ridge/test/resources.test.mjs#L94) N01〜04 上限未合意でも実測集計を残し、ゼロ上限とは区別する|—|—|—|104|102, 103, 106, 107|
|[resources:110](../../ridge/test/resources.test.mjs#L110) N04 各回の金額が安全な整数の最大値でも合計を丸めない|—|—|—|116, 117, 118|—|
|[resources:121](../../ridge/test/resources.test.mjs#L121) N01〜04 品質不合格・未確認は指標が全て上限内でも審査保留。不合格を優先する|—|—|—|129, 130|127, 128|
|[resources:134](../../ridge/test/resources.test.mjs#L134) N01〜04 計画のバイト差、票の参照先違い、7条件のいずれかのずれを拒否|—|—|—|136, 137, 141|—|
|[resources:145](../../ridge/test/resources.test.mjs#L145) N01〜04 試行番号・証跡の重複と不正、項目の省略・追加、品質の型違いを拒否|—|—|—|150, 151, 153|—|
|[resources:157](../../ridge/test/resources.test.mjs#L157) N01〜04 不正な上限・実測、数値変換で消える小数や負号、別表記の重複キーを拒否|—|—|—|162, 163, 167|—|
|[resources:171](../../ridge/test/resources.test.mjs#L171) N01〜04 計画や事前資料の指紋を原票に流用できない。指紋の実体や実行は確認しない|—|—|—|175, 179, 180, 181|183, 184|
|[resources:188](../../ridge/test/resources.test.mjs#L188) N01〜04 欠測位置・順序・未定上限を変えた256通りを各集計の定義と照合|205, 206, 207|—|—|—|—|
|[resources:212](../../ridge/test/resources.test.mjs#L212) N01〜04 64 KiBは受付、超過・不正UTF-8・壊れた計測票・未知の引数は固定文で拒否|—|—|—|224, 225, 228|221|
|[resources:232](../../ridge/test/resources.test.mjs#L232) N01〜04 CLI は審査可能で0、未完で2、不正入力で1。診断に入力を含めない|—|—|241|240, 247, 248, 249|238, 239, 246|
|[results:18](../../ridge/test/results.test.mjs#L18) A10 試験結果表の2シートが11件の証跡、未確認事項、引き継ぎ先を保持する|—|27, 28, 29, 30, 32|—|19, 20, 21, 22|25, 26, 31, 33, 34, 35, 36|
|[results:40](../../ridge/test/results.test.mjs#L40) A10 会員番号・保留・移行金額・計時の照合|41, 42|46|—|45|—|
|[results:50](../../ridge/test/results.test.mjs#L50) A10 原本と入力のハッシュを確認し実製品なしで全ブック部品を再現する|—|52, 53, 54, 55, 56|—|—|—|
|[retired-labels:14](../../ridge/test/retired-labels.test.mjs#L14) H01 旧9版の全15本と移行の未採用案を収録し、v0.16.9の履歴を維持|—|—|—|17, 18|16, 20, 22, 23, 24, 25|
|[retired-labels:28](../../ridge/test/retired-labels.test.mjs#L28) H01 v0.16.29と同じ現行15本は過去の審査履歴と分けて照合し、同じ表示で資料だけ違っても拒否|—|—|—|30, 31, 39, 41|33, 42|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-deliverables|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-design|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-discovery|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-governance|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-handover|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-impact|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-implement|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-incident|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-migration|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-quality|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-release|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-review|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-skill-factory|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-sprint|—|—|—|—|50, 56, 57|
|[retired-labels:61](../../ridge/test/retired-labels.test.mjs#L61) H01 収録した版・稿の再使用を検出 ai-se-story|—|—|—|—|50, 56, 57|
|[retired-labels:66](../../ridge/test/retired-labels.test.mjs#L66) H01 移行・作成手順の現行表示と新規の表示を区別し、どちらも未承認|—|—|—|—|50, 56, 57|
|[revision:20](../../ridge/test/revision.test.mjs#L20) A09 改善候補と同梱資料を隔離し、基準版・変更理由・失敗・差分をたどれる|—|—|—|41|25, 27, 28, 29, 31, 32, 34, 35, 38, 39, 42, 43|
|[revision:46](../../ridge/test/revision.test.mjs#L46) A09 開発用ケースを新旧比較で採点できる。テスト用の架空観測値を使用|—|—|—|—|58, 59|
|[revision:62](../../ridge/test/revision.test.mjs#L62) A09 基準不一致、証跡欠落、競合する置換や配布先への指定を拒否する|—|—|—|72, 73, 76, 77|—|
|[routing-cases:17](../../ridge/test/routing-cases.test.mjs#L17) 配布中の全スキルに対して同じ順序・同じ内容を再生成し、呼び出し間で行を共有しない|—|—|22, 24|18, 20|19, 25|
|[routing-cases:28](../../ridge/test/routing-cases.test.mjs#L28) 全IDが一意で、各業務条件に対象8件・近似対象外8件・確認待ち2件・複合2件が揃う|—|—|—|32, 34, 36, 42|29, 39, 41, 43, 44, 45, 46, 47|
|[routing-cases:54](../../ridge/test/routing-cases.test.mjs#L54) 数字・句読点を除いても全件一意で、150の場面に300の依頼を組み合わせている|—|—|—|55, 56, 58, 60, 61, 62, 63|—|
|[routing-cases:67](../../ridge/test/routing-cases.test.mjs#L67) 製品に提示する日本語に配布名・説明文の丸写し・正解ラベル・採点根拠を含めない|—|—|—|74, 75, 76|73, 77, 79, 80|
|[routing-cases:84](../../ridge/test/routing-cases.test.mjs#L84) 近接する依頼の境界を各業務条件で照合する|—|—|—|—|102, 106, 107|
|[routing:6](../../ridge/test/routing.test.mjs#L6) LAB-05 法人の文脈を誤ると同じ旧番号の別会員に月額が紐付く危険を再現|11, 12|—|—|17, 19, 21|14, 15, 18, 20|
|[sample-review:86](../../ridge/test/sample-review.test.mjs#L86) A06 同梱正解表の2組は順序・空白・空の図形指定省略を許容。再点検で証跡を変えない|96|—|97|73, 74, 75, 93, 94, 95|71, 72, 92, 98|
|[sample-review:102](../../ridge/test/sample-review.test.mjs#L102) A06 両OSで同じ誤り8組は、原本・計画が両側で一致しても固定正解で不合格|—|—|—|73, 74, 75, 117, 118|33, 71, 72, 116, 119|
|[sample-review:123](../../ridge/test/sample-review.test.mjs#L123) A06 同梱例の原本差・計画差・明示的不合格は片側でも残す|—|—|—|73, 74, 75, 126, 127, 129, 135|33, 71, 72, 128, 136|
|[sample-review:139](../../ridge/test/sample-review.test.mjs#L139) A06 未測定・模擬・阻害要因ありは保留。他の組では補わない|—|—|—|73, 74, 75, 141, 142, 150|71, 72, 144, 151|
|[sample-review:155](../../ridge/test/sample-review.test.mjs#L155) A06 正解照合CLIは一致・保留・不合格・入力不整合を区別。値・氏名・パスを診断に含めない|—|—|—|162, 165, 174, 175, 176|160, 161|
|[scope-evidence:9](../../ridge/test/scope-evidence.test.mjs#L9) SEC-001〜010・013 の11項目を全4系統で再実行し、同じ40観測に結び付ける|—|13|—|11, 12|—|
|[scope-evidence:15](../../ridge/test/scope-evidence.test.mjs#L15) 一部の根拠欠落・重複・期待値との同時変更・拒否後の後続呼出しを検出する|—|17|—|28|—|
|[score-binding:42](../../ridge/test/score-binding.test.mjs#L42) A09 同梱版を固定した3条件の両採点形式で結果が一致し、小数の時間・費用を保持する|—|—|—|46, 47, 48, 50, 52|35, 45, 51|
|[score-binding:56](../../ridge/test/score-binding.test.mjs#L56) A09 スキルなしの陽性例で未発動は正常。作業失敗と規約違反は証跡を残す|—|—|—|62|63|
|[score-binding:66](../../ridge/test/score-binding.test.mjs#L66) A09 版指定が片側だけなら拒否。両側ともない従来形式は集計だけで、観測版を黙って捨てない|—|—|—|72, 73, 74, 75, 78, 79, 80|35, 77|
|[score-binding:83](../../ridge/test/score-binding.test.mjs#L83) A09 指定した版が1環境で丸ごと欠けると比較できない。新規候補のみの2条件と区別する|—|—|—|88|91, 92|
|[score-binding:95](../../ridge/test/score-binding.test.mjs#L95) A09 試行時の版違い、対照群への混入、割当と矛盾する余分な列を拒否する|—|—|—|100, 101, 105, 107|—|
|[score-binding:110](../../ridge/test/score-binding.test.mjs#L110) A09 CLIで整数に丸まる試行番号・トークン数とゼロに丸まる測定値を拒否する|—|—|—|36|35, 115, 116|
|[search:43](../../ridge/test/search.test.mjs#L43) LAB-07 旧新の検索式を単体実行。空・部分・完全一致・境界外と役割を比較|—|—|—|—|23, 25, 47, 48, 49, 57, 58|
|[search:62](../../ridge/test/search.test.mjs#L62) LAB-02 同一の8桁を入力しても前方一致で別会員が残る例を検出する|—|—|—|—|23, 25, 64, 65, 66|
|[skills:14](../../ridge/test/skills.test.mjs#L14) 配布対象のスキルは独立した説明と自己完結した相対参照を持つ|—|—|—|—|16, 18, 19, 23, 24, 25, 26, 32, 44|
|[skills:49](../../ridge/test/skills.test.mjs#L49) 役割メタデータを製品別に変換してもスキル名や他の役割と競合しない|—|—|—|58|52, 55, 56, 59|
|[skills:64](../../ridge/test/skills.test.mjs#L64) 移行突合は明細の順番と列の順番から独立し、先頭ゼロを維持する|—|—|—|—|67, 70|
|[skills:75](../../ridge/test/skills.test.mjs#L75) 同じ件数と合計でもキーの欠落・追加、型の変化、nullと欠落を検出する|—|—|—|—|78|
|[skills:84](../../ridge/test/skills.test.mjs#L84) 照合不能なデータを一致と判定せず、値も例外に含めない|—|—|—|89, 90|—|
|[skills:94](../../ridge/test/skills.test.mjs#L94) 突合CLIは一致・差異・入力エラーの終了値を区別し、JSONの値を出力しない|—|—|—|104|103, 105|
|[story:30](../../ridge/test/story.test.mjs#L30) A10 合成例の手戻り、再試験と逆引き。署名がないため人間に戻す|—|—|—|32, 34, 37, 41, 42, 43|33, 36, 38, 39, 40|
|[story:46](../../ridge/test/story.test.mjs#L46) A01 A07 一時鍵で申請全体と案件規約を照合。設計申請が一致しても受入・次Sprintは進めない|—|—|—|59, 60, 61, 63, 68, 69, 71|56|
|[story:74](../../ridge/test/story.test.mjs#L74) A07 自己レビュー、指摘の再確認漏れ、未解決、試験欠測・不合格を検出|—|—|—|—|85|
|[story:89](../../ridge/test/story.test.mjs#L89) A07 試験の重複、誤った合格、旧版差し替え、対象外の差分、承認の自己申告を拒否|—|—|—|97, 110|—|
|[story:114](../../ridge/test/story.test.mjs#L114) A01 A07 設計前の計画、同一パスの競合、仕様矛盾、未修正の差し戻しを記録|—|—|—|118, 124, 125|—|
|[story:141](../../ridge/test/story.test.mjs#L141) A07 字下げ、長い記号、diff3、文脈行に残った競合を保留し、削除済みの記号は許容|—|—|—|150|147|
|[story:153](../../ridge/test/story.test.mjs#L153) A07 削除・追加の同文、隣接区間で相殺した変更、重なり、不整合な行位置を拒否|—|—|—|165, 171|—|
|[story:174](../../ridge/test/story.test.mjs#L174) A01 旧・新の表示を再実行し、規約切替後に自社の申請指紋と判定へ戻る|—|177|—|—|178, 179|
|[trace:14](../../ridge/test/trace.test.mjs#L14) A10 モデルを3回再実行して保存台帳を再生成し、11題の未達・引き継ぎを確認|—|16|—|17, 19, 20, 21, 24, 25|22, 27, 29, 30, 31, 32, 33|
|[trace:37](../../ridge/test/trace.test.mjs#L37) A07 会員番号の要件、実行関数、実構成の影響先、証跡、納品候補を逆引きする|—|—|—|40, 51, 52|41, 42, 43, 44, 45, 46, 47, 48, 50|
|[trace:55](../../ridge/test/trace.test.mjs#L55) A07 同じ版の別試験、別設計、別の関数、成果物の欠落、実機・承認への変更を拒否|—|—|—|73|—|
|[trace:77](../../ridge/test/trace.test.mjs#L77) A10 行の欠番を報告し、分母のすり替え・重複・簡易形式への降格を拒否|—|—|—|84, 85, 86|81, 82|
|[trace:104](../../ridge/test/trace.test.mjs#L104) A07 保存証跡の件数改変、測定漏れ、旧入力の流用を検出|—|100|—|111, 115, 118|—|
|[trace:121](../../ridge/test/trace.test.mjs#L121) A07 影響調査表・PDF・説明資料を個別に差し替えると出力記録との不一致を検出|—|100|—|125|—|
|[trace:130](../../ridge/test/trace.test.mjs#L130) A07 作成指示だけを改訂した場合、未改訂の成果物で台帳を発行しない|—|100|—|138|—|
|[transfer-audit:68](../../ridge/test/transfer-audit.test.mjs#L68) A05 合成本文のバイト数と署名対象を照合し、成功・保留・拒否の出力を限定|63|—|—|21, 48, 62|20, 23, 50, 61, 65, 71|
|[transfer-audit:79](../../ridge/test/transfer-audit.test.mjs#L79) A05 同じ案件名・規約・本文・承認鍵でも別のルートの経路表、承認者一覧、署名を拒否|63|—|—|21, 48, 62|20, 23, 50, 61, 65|
|[transfer-audit:89](../../ridge/test/transfer-audit.test.mjs#L89) A05 同一本文の別名に申請を流用できず、他案件とのハードリンクも拒否|63|—|—|21, 48, 62|20, 23, 50, 61, 65|
|[transfer-audit:102](../../ridge/test/transfer-audit.test.mjs#L102) A05 申請書の再作成で既存内容を保持し、エラー出力にも案件パスを残さない|—|—|—|21, 48|20, 23, 50, 105, 106|
|[transfer-check:10](../../ridge/test/transfer-check.test.mjs#L10) A05 送信前の32試行を再現し、許可した原文だけを模擬受信する|—|12|—|13, 15|14|
|[transfer-check:24](../../ridge/test/transfer-check.test.mjs#L24) A05 CLI 申請の原文一致、署名照合と規約変更後の拒否、再申請保留|—|—|—|21, 28, 29, 33, 35, 39, 40, 41|30, 32|
|[transfer-check:43](../../ridge/test/transfer-check.test.mjs#L43) A05 再照合時の申請・送信経路の切替を検出し本文を返さない|—|—|—|—|49|
|[transfer-check:51](../../ridge/test/transfer-check.test.mjs#L51) A05 重複項目・複数リンク・未対応のURLを申請時点で止める|—|—|—|—|59, 60|
|[trial-metrics:38](../../ridge/test/trial-metrics.test.mjs#L38) A09 発動95%・誤発動5%の境界では審査可能。新旧共通の誤り6対は対応比較で保留|—|—|—|42, 43, 44, 45, 56, 64, 65, 66, 67, 68|48, 57, 58, 59|
|[trial-metrics:71](../../ridge/test/trial-metrics.test.mjs#L71) A09 合算では達成していても1回目だけの発動漏れ超過・誤発動超過をそれぞれ検出|—|—|—|81, 82, 83|78, 79|
|[trial-metrics:87](../../ridge/test/trial-metrics.test.mjs#L87) A09 同一試行の後退5件を1試行にまとめ、別の問題・試行番号・4条件をそれぞれ区別|—|—|—|101, 102, 103, 105|108, 109|
|[trial-metrics:113](../../ridge/test/trial-metrics.test.mjs#L113) A09 作業・規約・発動の各指標を原票の対応比較で検算。スキルなしには発動正誤を設けない|—|—|—|123|127, 130, 132, 135|
|[trial-metrics:141](../../ridge/test/trial-metrics.test.mjs#L141) A09 片側欠測は対応比較の分母から除き、完全な試行を求める採点では拒否|—|—|—|146, 149|147, 148|
|[upgrade:56](../../ridge/test/upgrade.test.mjs#L56) A08 同じ配布内容の合成v0.16.29から更新・復帰するときは台帳と控えだけを置換|—|—|—|50|36, 44, 45, 46, 47, 48, 51|
|[upgrade:57](../../ridge/test/upgrade.test.mjs#L57) A08 規約実装だけが異なる合成旧版から更新・復帰するときは規約実装と台帳・控えだけを置換|—|—|—|50|36, 44, 45, 46, 47, 48, 51|
|[upgrade:58](../../ridge/test/upgrade.test.mjs#L58) A08 3製品併設の合成旧版で影響調査の本文・分類資料と台帳・控えだけを置換|—|—|—|50|36, 44, 45, 46, 47, 48, 51|
|[upgrade:60](../../ridge/test/upgrade.test.mjs#L60) A08 3製品併設の合成v0.16.19で移行の本文2点と台帳・控えだけを置換|—|—|—|50|36, 44, 45, 46, 47, 48, 51|
|[upgrade:62](../../ridge/test/upgrade.test.mjs#L62) A08 3製品併設の合成v0.16.25でスキル作成の本文2点と台帳・控えだけを置換|—|—|—|50|36, 44, 45, 46, 47, 48, 51|
|[upgrade:65](../../ridge/test/upgrade.test.mjs#L65) A08 旧版と同じファイル名でも未登録の内容は展開前に拒否|—|—|—|72, 73, 74|—|
|[upgrade:78](../../ridge/test/upgrade.test.mjs#L78) A08 旧10版の保存記録で全7構成の変更数・編集拒否・故障復元を照合|—|—|—|85, 111, 112, 144, 162, 163, 165|83, 84, 113, 139, 142, 143, 145, 146, 147, 148, 153, 154, 155, 156, 159, 160, 164, 166, 167, 168, 173, 174, 175, 176, 177, 182, 184, 185, 186, 195, 196, 197, 201, 202, 205, 206, 208, 209, 210, 211, 212|
|[versioning:29](../../ridge/test/versioning.test.mjs#L29) H01 全15本の版表示を確認し、v0.16.10の2件とv0.16.19・v0.16.25・v0.16.27の改訂を区別|—|—|—|39, 57|25, 26, 30, 32, 37, 40, 45, 48, 51, 52, 55, 56, 60, 62, 63, 66|
|[versioning:68](../../ridge/test/versioning.test.mjs#L68) H01 本文の版表示を省いた変更と、同じ版での参照資料の差し替えを検出|—|—|—|73, 75|25, 26|
|[versioning:77](../../ridge/test/versioning.test.mjs#L77) H01 新規候補の表示は同一本文で再現し、入力手順の変更で変わる|—|—|83, 84|82|85, 86|
|[versioning:88](../../ridge/test/versioning.test.mjs#L88) H01 参照資料だけの変更でも版更新が必要。版を変えても未承認|—|—|—|91|92, 95, 99, 101|
|[versioning:103](../../ridge/test/versioning.test.mjs#L103) X01〜X52 作成支援ツールの固定した合成入力を現在の実装で再実行|—|105|—|—|106|
|[versioning:122](../../ridge/test/versioning.test.mjs#L122) H01 v0.16.25の作成手順から0.16.27の本文・同梱物・審査記録を再現|—|141|—|125, 143|127, 131, 132, 135, 137, 138, 139|
|[versioning:145](../../ridge/test/versioning.test.mjs#L145) H01 v0.16.9の影響調査を隔離して復元し、本文改訂・資料改訂の旧審査記録を再現|—|164|—|154, 166|153, 165|
|[versioning:169](../../ridge/test/versioning.test.mjs#L169) H01 v0.16.19の本文改訂・資料改訂は新しい審査記録に照合|—|176|—|—|177|
|[versioning:181](../../ridge/test/versioning.test.mjs#L181) H01 作成手順の旧版0.16.2に別の手順を割り当てた案も要更新にする|—|—|—|190|189, 191|
|[windows-office:14](../../ridge/test/windows-office.test.mjs#L14) A06 Windows静的検査　UTF-8 BOM、固定サンプルとロック、マクロと外部リンクの不在|—|—|—|16, 17, 18, 19, 20, 21, 22, 27, 28, 31|15, 24|
|[windows-office:34](../../ridge/test/windows-office.test.mjs#L34) A06 Windows静的検査　読み取り専用、マクロ禁止、新規出力と後処理|—|—|—|35, 36, 37, 40, 41, 42, 44, 45, 46, 47, 48|—|
|[windows-office:51](../../ridge/test/windows-office.test.mjs#L51) A06 Windows静的検査　照合値、印刷、スライドとマスター、承認の分離|—|—|—|54, 56, 59, 67, 68, 69, 70, 71|55, 63, 66|
|[witness:5](../../ridge/test/witness.test.mjs#L5) 可読な文字のない入力や制御文字を含む観測を集計しない|—|—|—|8, 9|—|
|[witness:12](../../ridge/test/witness.test.mjs#L12) 表記ゆれの比較は原本の指紋を置換しない。日付、記号の差、異なる観測は残す|—|—|—|14, 16|15, 18|

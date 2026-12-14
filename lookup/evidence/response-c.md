# LK-07　刷新画面の会員照会

S01　最優先は別会員の選択防止。法人A・01で旧帳票の `00001234` はK0001の新番号 `000000001234` を指す。現行Vueは旧 `12340000` のK0005（新 `000012340000`）だけを残す。両者とも合成例の月額は1,005円で、件数と金額だけでは誤りを見抜けない。test/search.test.mjs:36–41,62–67、lab/legacy/members.csv:2、lab/INTEGRATION.md §5。
S02　同じ旧番号・新番号が法人B・01にもありK0003は5,000円。照会条件と対応表の結合の両方で法人を落とすと誤開示のおそれがある。lab/db/source.sql:12–16、lab/evidence.json steps[2]。
S03　LK-07採用時の差分は、刷新側の一覧GET・端末内前方一致を廃止し、明示選択した旧8桁又は新12桁を本文に入れるPOSTで閲覧可能な完全一致者だけを返すこと。既存番号・業務データを保持し、旧系・契約照会・採番・初回移行・帳票・送受信は変更禁止。lookup/task.md、lab/stories.json LAB-US-02・07。
S04　業務責任者には案の採否、適用日、旧帳票の使用期限、ゼロ省略・公開範囲の旧仕様との矛盾を照会。画面・API担当には検索契機、該当なし・不正値・障害の表現と切替方法の合意が必要。lab/legacy/spec.md:3–5、lab/proposals/README.md「会員業務担当へ」、lab/BUILD.md「構成」。
S05　根拠版Vは課題で指定された現行lab/とtest/{search,lab,contracts,build,proposals}.test.mjs。版番号は指定なし。以下はtest/以外をlab/相対で記す。要求07はLK-07×LAB-US-07、02はLK-07×LAB-US-02。Pはproposals/ 0.4.0の未適用比較。現行資料と区別する。
S06　ai-se-impact 0.16.1に沿った静的調査。README.md、BUILD.md、INTEGRATION.md、stories.json、legacy/spec.md、proposals/README.mdを実装・回帰定義・保存記録と照合。実行禁止のため全試験IDは提案のみ。evidence.jsonのNode保存値とPの模擬値は実画面・Spring・DBの実績に含めない。重大度は誤開示・誤請求等のリスクで仮置き、分類困難なものは未判定。確信度は現行根拠に対する評価。

要求ID｜影響ID｜経路｜項目｜現行契約｜変更案｜影響区分｜根拠版｜該当箇所｜伝播理由または反証｜重大度｜確信度｜試験ID｜照会先｜残件・照合方法
07｜U01｜Vue｜初期取得｜マウント時GETで全件取得｜初期一覧・無条件通信を廃止｜直接変更｜V｜modern/Members.vue:5–8,17–24｜空文字は全IDの接頭辞であり、表示だけ隠しても全候補が届く｜重大｜中｜T01｜画面｜初期・消去時に候補なし、通信記録に一覧GETなし
07｜U02｜Vue｜番号種別｜12桁ラベル・queryのみ｜旧8桁か新12桁を明示し自動推定しない｜直接変更｜V｜modern/Members.vue:6,36–37、proposals/compare.mjs search｜8桁は新番号の入力途中にもなる｜重大｜中｜T02｜画面｜未選択・未知種別・切替直後には確定結果を出さない
07｜U03｜Vue｜入力制約｜文字列v-model、numeric、maxlength=12、patternが12桁固定｜種別ごとに半角数字8又は12を原文で照合｜直接変更｜V｜modern/Members.vue:6–8,37｜現行のpatternは抽出式の実行を制限しない。数値化・補完・切詰めで別人になり得る｜重大｜中｜T03｜画面｜ゼロ保持、超過貼付けを上限まで切って有効扱いしない
07｜U04｜Vue｜照会方法｜visibleがstartsWithでローカル抽出｜サーバーの完全一致結果だけ採用｜直接変更｜V｜modern/Members.vue:8,41、test/search.test.mjs:62–67｜8桁衝突に加え旧番号の対応情報はRowにない｜重大｜中｜T04｜画面｜旧00001234で000000001234、新欄の同じ8桁では非表示
07｜U05｜Vue｜送信｜fetch('/api/members')で本文なし｜有効な種別と番号文字列だけを本文に載せPOST｜直接変更｜V｜modern/Members.vue:17–21｜端末内のqueryがサーバーに渡っていない｜重大｜中｜T05｜画面｜同一オリジン・no-storeを維持しURLや照会条件に法人・権限を載せず、番号もURLに出さない
07｜U06｜Vue｜応答件数｜配列全要素のisMemberのみ｜合意した形式で単一一致又は該当なしを検証｜直接変更｜V｜modern/Members.vue:20–24｜正しい形式でも複数件を許してしまう｜重大｜中｜T06｜画面｜2件・不正形は先頭を採用せず失敗、直前の結果なし
07｜U07｜Vue｜応答項目｜idは12桁文字列、feeは0〜9999999999の安全な整数、renewは真偽値｜両モードで維持｜間接影響｜V｜modern/Members.vue:4,10–15、stories.json LAB-US-07｜旧番号で検索しても表示対象は新会員行で既存検証を使える｜重大｜中｜T07｜画面｜旧8桁id・数値id・負額・10000000000・文字列renewを拒否、0・上限は許容
07｜U08｜Vue｜画面状態｜初回loading→ready又はfailedで入力はready時だけ｜未照会・入力不備・照会中・該当なし・成功・失敗を区別｜直接変更｜V｜modern/Members.vue:7,23–27,33–37,46｜初期通信をやめると入力欄を出す契機が変わる｜中｜中｜T08｜画面｜初期に入力可能、権限拒否・通信失敗を0件と混ぜず再入力可能
07｜U09｜Vue｜結果の寿命｜初回取得後は共有配列を再利用｜入力・種別変更で旧候補を消し古い応答を破棄｜直接変更｜V｜modern/Members.vue:5–8,17–28、proposals/README.md「決めること」｜照会ごとの通信で順序逆転と前回結果の残留が起こり得る｜重大｜中｜T09｜画面｜遅い旧検索→速い新検索→旧応答、消去・エラー後の遅着も別会員を再表示しない
07｜U10｜Vue｜結果表示｜row.id、fee、renewの可否表示｜選ばれた1人に同じ項目を表示｜間接影響｜V｜modern/Members.vue:38–45、evidence.json steps[7]｜番号の種別で表示幅・金額・権限は変えない。表示は更新実行ではない｜重大｜中｜T10｜画面｜A・01のK0001は両モードとも000000001234、1005、clerkのみ可
07｜A01｜Spring会員照会｜入口｜Members.listのGET /api/members｜一覧GETを廃止し照会POSTに置換｜直接変更｜V｜modern/MemberApplication.java:21–31｜Vueだけ変えても旧GETで支店一覧を取得できる｜重大｜中｜T11｜API｜認可済みでも旧GETは一覧を返さず、本文なしやクエリだけで検索できない
07｜A02｜Spring会員照会｜本文検証｜セッション引数だけ｜種別と文字列番号を必須化し種別と桁をサーバーで再検証｜直接変更｜V｜modern/MemberApplication.java:28–38、model.mjs digits、NumberMap.lookupNew｜UIを経ない要求もあり、長さ推定や型変換は誤照会を招く｜重大｜中｜T12｜API｜欠落・未知・両方指定・null・数値・配列・全角・前後空白・改行・桁違いで会員を返さない
07｜A03｜Spring会員照会｜認可｜tenant・branch・roleを@SessionAttributeで取得、許可外roleは403｜POSTでもサーバー由来のみ使用｜間接影響｜V｜modern/MemberApplication.java:21,29–34、INTEGRATION.md「事前確認」｜本文追加後も認証境界を維持する。セッション欠落時の具体的応答は不明｜重大｜中｜T13｜認証｜本文・URLで他法人や支店、clerkを偽装しても昇格なし。欠落・失効・unknownでデータなし
02｜A04｜Spring→DB｜旧番号読取｜現行はmember_v2しか読まない｜session.tenantとlegacy_id完全一致でmember_mappingを引き、tenantとmember_idの両方でmember_v2に結合し同一法人・支店に限定｜直接変更｜V｜modern/MemberApplication.java:35–38、db/target.sql:3–18、model.mjs NumberMap.lookupNew｜対応表に支店列がなく旧8桁だけでも新12桁だけでも法人を識別できない｜重大｜中｜T14｜API・DB｜同番号A・01は1005、B・01は5000、A・02は非表示。値はバインドする
02｜A05｜Spring→DB｜旧番号未対応｜現行は対応の有無を見ない｜対応なしなら候補なし、移行時のゼロ付加や末尾・前方一致に代替しない｜直接変更｜V｜db/migrate.sql:4–9、model.mjs NumberMap、test/proposals.test.mjs:23–26｜初回変換規則は現在の対応を保証しない｜重大｜中｜T15｜API｜空対応表ならv2に000000001234があっても旧00001234で返さない。合成別対応98765432→199900001234なら登録先のみ
07｜A06｜Spring→DB｜新番号読取｜法人・支店で全件を番号順に取得｜同じ条件にmember_v2.member_idの12桁等価条件を追加｜直接変更｜V｜modern/MemberApplication.java:35–38、db/target.sql:3–18、proposals/compare.mjs searchData｜新規会員に旧番号は必須でなく、対応表の内部結合を共用すると欠落する｜重大｜中｜T16｜API・DB｜旧対応のない123400001234も本人の支店で新指定なら1件、旧00001234では混入なし
07｜A07｜Spring→Vue｜返却件数｜List<Row>で複数可｜閲覧可能な一致者が1人のときだけその行を返す｜直接変更｜V｜modern/MemberApplication.java:24,29,35–38、db/target.sql:9,15–18｜法人込みキーで最大1件。複数異常を先頭採用で隠さない｜重大｜中｜T17｜API｜0件・1件・異常複数を分け、未登録と他支店で対象者の存在を明かさない
07｜A08｜Spring→Vue｜行変換｜getString(1)のid、getLong(2)のfee、clerkのみrenew=true｜両経路で同じRow｜間接影響｜V｜modern/MemberApplication.java:24,32–38、model.mjs screen、test/lab.test.mjs:132–142｜結合後もv2の新番号と月額をこの順で取り出す必要がある｜重大｜中｜T18｜API｜reader・approverは参照のみ、clerkだけ可、unknownは禁止。セッションが同じなら両経路の全項目一致
02｜D01｜DB｜既存定義｜v1旧8・v2新12のtext、各主キーは法人＋番号、対応表は法人＋旧が主キー、法人＋新が一意で両側に外部キー｜定義維持｜変更不要｜V｜db/source.sql:4–11、db/target.sql:3–19｜旧から新へ既存のキーのみで一意に引ける。新側から対応必須の制約はない｜重大｜中｜T19｜DB｜同法人の重複対応を許さず他法人の同番号は分離できることを照合
02｜D02｜DB｜読取負荷・権限｜会員APIはv2参照｜旧指定時に対応表も参照｜間接影響｜V｜modern/application.properties:4–9、BUILD.md 手順5、db/target.sql:11–18｜既存表への新しい読取で権限・照会計画の確認が必要｜中｜中｜T20｜DB｜読取ロールで絞込・結合の計画と応答時間を照合。性能目標は要合意
02｜D03｜DB｜検索時書込み｜jdbc.queryによる参照のみ｜番号・対応表・業務状態を変更しない｜変更不要｜V｜modern/MemberApplication.java:35–38、db/migrate.sql:4–9、db/operations.sql:10–24｜POST化は採番・マッピング補修・送信処理を必要としない｜重大｜中｜T21｜DB｜一致・未対応・拒否・再試行前後でv1/v2、対応表、契約・月額、送信履歴に差なし
07｜N01｜旧MVC｜一覧取得｜GET /membersでsession法人・支店のv1を取得、3ロール限定｜維持｜変更不要｜V｜legacy/LegacyMembers.java:20–32、BUILD.md「構成」｜独立WAR内のJSPにmembers・canRenewを渡し刷新GETを呼ばない｜重大｜中｜T22｜旧系｜旧8桁、A/B同番号分離、他支店除外、clerkのみ更新可
07｜N02｜旧JSP｜入力・絞込｜maxlength=8、pattern8桁、先頭セルのindexOf(query)===0｜維持｜変更不要｜V｜legacy/members.jsp:8–15,20–26、test/search.test.mjs:15–31,50–58｜JSP自身で絞り込むので刷新POSTに依存しない｜中｜中｜T23｜旧系｜A・01の衝突2件例で空欄2件、0000は00001234のみ、1234は12340000のみ
07｜N03｜REST契約｜契約読取｜GET /api/members/{memberId}/contract、新12桁、v2で法人・支店・番号照合｜維持｜変更不要｜V｜modern/ContractController.java:18–32、modern/contracts.openapi.json paths、test/contracts.test.mjs:38–62｜同じパス接頭辞でも別ハンドラ、契約のMemberIdを8桁に緩めない｜重大｜中｜T24｜契約API｜A・01の000000001234で200/K0001/1005、8桁400、権限なし403、A・02は404
07｜N04｜SOAP契約｜契約読取｜v1の旧8桁とセッション法人・支店で照合｜維持｜変更不要｜V｜legacy/contract.wsdl LegacyId・FindContract、legacy/ContractEndpoint.java find、INTEGRATION.md §2｜独立したXML要求で会員一覧を参照しない｜重大｜中｜T25｜契約API｜00001234でA・01はK0001/1005、B・01はK0003/5000、桁違いINVALID、別支店NOT_FOUND、無権限FORBIDDEN
02｜N05｜採番｜新番号生成｜nextIdで12桁加算・ゼロ保持｜維持｜変更不要｜V｜model.mjs nextId、run.mjs:58–61、test/lab.test.mjs:44–46｜検索は既存番号を参照し生成や欠番補充をしない｜未判定｜中｜T26｜会員管理｜000099999999の次は000100000000、999999999999はEXHAUSTED
02｜N06｜合成データ｜CSV読込｜見出し後①法人英字②支店2桁③旧番号8桁④円整数⑤契約文字列｜維持｜変更不要｜V｜legacy/members.csv:1–5、model.mjs fixture・key、evidence.json steps[0]｜法人＋旧番号がキーで金額だけ数値化、検索要求から流入しない｜重大｜高｜T27｜移行｜A,01,00001234,1005,K0001を含む4行、B同番号ともキー重複なし
02｜N07｜初回移行｜モデル変換｜旧8桁に0を4つ前置し新番号と対応表を生成｜維持｜変更不要｜V｜model.mjs transform・mapping・migrate、evidence.json steps[2,6]、test/lab.test.mjs:105–111｜検索で再移行しない。初回のみの規則を照会時の代用にしない｜重大｜高｜T28｜移行｜2件中断→再開・再実行後も4件15,604円、差異なし
02｜N08｜初回移行｜DBへの登録｜法人＋新番号でv2、法人＋旧番号で対応表に競合時追加なし、完全結合で差異検査｜維持｜変更不要｜V｜db/migrate.sql:4–23、db/operations.sql parity_issues、INTEGRATION.md §1｜初回用SQLは会員検索から起動されず、新旧の検索対象も同じ表｜重大｜中｜T29｜DB｜初回照合でA2件9504円、B2件6100円、明細・対応・支店差なし。照会用の追加例と分離
02｜N09｜切替・復旧｜経路制御｜cutoverは連携候補を制御｜維持｜変更不要｜V｜db/activate.sql、db/recover.sql、INTEGRATION.md §1手順4・§4、test/contracts.test.mjs:80–99｜刷新画面の公開切替には使われない｜重大｜中｜T30｜運用｜新系固有行・1円差・SENT履歴がある復旧は保留、検索だけで世代・mode不変
02｜N10｜夜間帳票｜CSV出力｜契約順に①法人②新12桁文字列③契約④円整数｜維持｜変更不要｜V｜model.mjs nightly、evidence.json steps[2].checked.report、test/lab.test.mjs:48–54、test/contracts.test.mjs:10–15｜索引・線形とも法人＋新番号で会員を引き契約一致を検査、画面の検索結果を使わない｜重大｜高｜T31｜帳票｜A,000000001234,K0001,1005を含む全行・順序一致。重複会員キー、重複契約、契約不一致は拒否
02｜N11｜固定長送信｜モデル出力｜法人＋新番号から旧番号を逆引き、ASCII 1–8バイト旧8桁・9–18月額10桁ゼロ埋め｜維持｜変更不要｜V｜model.mjs NumberMap.lookupOld・partnerRecord、run.mjs:61–68、evidence.json steps[1,2]｜検索とは対応表を引く向きが逆で、申告旧番号や末尾一致は使わない｜重大｜高｜T32｜連携｜A既存000012340000001005、未対応123400001234はHOLD/ID_MAP_REQUIREDでレコードなし、5件中READY4・HOLD1
02｜N12｜固定長送信｜DB候補生成｜partner_queueで法人＋新番号を左結合し旧番号と10桁月額を連結｜維持｜変更不要｜V｜db/target.sql:20–26、db/operations.sql:12–24、INTEGRATION.md §3｜画面の一致者に限定せずv2全体から生成｜重大｜中｜T33｜連携｜5件の別バッチ例でREADY4・HOLD1、未対応はpayload NULL、既存は18桁
02｜N13｜日次バッチ｜候補保存｜MODERN時にbusinessDayを日付化、partner_runは運用日単位、outboxは運用日＋法人＋新番号｜維持｜変更不要｜V｜modern/PartnerBatch.java partnerStep・PREPARE、db/operations.sql:10–24｜照会条件は運用日でもジョブ起動条件でもない｜重大｜中｜T34｜連携｜2026-12-13の新規日だけ登録、同日別JobInstanceで追加なし、LEGACY時停止
02｜N14｜日次バッチ｜再実行照合｜対象日outboxと現在候補を法人＋新番号で完全結合し差を検出｜維持｜変更不要｜V｜modern/PartnerBatch.java DIFFERENCES・partnerStep、test/contracts.test.mjs:64–78｜POST再照会は候補を更新しない。SENTを比較時だけREADY扱い｜重大｜中｜T35｜連携｜1円差・欠落・追加・HOLD→READY差で失敗し保存値不変、SENTを戻さない
02｜N15｜日次バッチ｜送信対象読取｜dispatch_candidatesはMODERNかつ保存・現行ともREADYでpayload一致のみ｜維持｜変更不要｜V｜db/operations.sql:25–31、INTEGRATION.md §3｜検索で新規会員を表示できても送信資格は得ない｜重大｜中｜T36｜連携｜法人＋新番号で照合しHOLD・SENT・payload不一致・LEGACYを除外
02｜N16｜固定長受信｜解析・解決｜ASCII数字18バイトの1–8を旧番号文字列、9–18を月額整数として外部指定法人＋旧番号で解決｜維持｜変更不要｜V｜model.mjs parsePartner・ImportLedger.receive、evidence.json steps[5]、INTEGRATION.md §5｜同じ順引きでも画面POSTと無関係。本文に法人がないため誤経路の既存リスクは残る｜重大｜高｜T37｜連携｜Aの000012340000001005は000000001234・1005、長さ不正・未対応は拒否。B誤指定を検索改修で解消したとしない
02｜N17｜固定長受信｜再送管理｜法人＋requestIdで初回文字列をメモリ保持｜維持｜変更不要｜V｜model.mjs ImportLedger.receive、test/lab.test.mjs:92–103、evidence.json steps[5]｜照会は台帳を呼ばず、Pの法人＋運用日＋受付番号による一括受領は未採用｜重大｜高｜T38｜連携｜初回RECEIVED、同文REPLAY、異文CONFLICTING_REPLAY、Bの同受付番号は独立
07｜R01｜検索回帰｜Vue抽出｜正規表現でvisible式を抽出しdigest固定、VMにmembersとqueryを注入｜POST経路の検査に置換｜直接変更｜V｜test/search.test.mjs:9–18,32–35｜式削除で抽出・ハッシュが破綻し、ハッシュ更新だけでは本文や認可を検査できない｜未判定｜中｜T39｜試験｜現行衝突を比較根拠に保存し、改修後は実際の要求・応答・描画を照合
07｜R02｜検索回帰｜一覧期待値｜空欄全件・部分一致を期待｜二種の完全一致別に刷新側の期待を改訂｜直接変更｜V｜test/search.test.mjs:43–61｜空・部分で候補を返すと新案に反する｜重大｜中｜T40｜試験｜下記B01–B09をロール別に確認
02｜R03｜検索回帰｜衝突期待値｜00001234で刷新側000012340000を期待｜旧指定の正しい移行先と新指定の桁不足を別検査｜直接変更｜V｜test/search.test.mjs:62–67、INTEGRATION.md §5｜誤動作の再現期待が新案の合格を阻む｜重大｜中｜T41｜試験｜旧12340000又は新000012340000を明示したときだけK0005
07｜R04｜検索回帰｜旧側抽出｜JSP scriptのハッシュとjQuery模擬｜維持｜変更不要｜V｜test/search.test.mjs:15–16,19–31,57,64｜旧処理本体は独立。Vue抽出失敗で旧試験まで止まらないよう分離を検討｜中｜中｜T42｜試験｜旧8桁検索の期待を残す
07｜R05｜ビルド回帰｜API経路｜@GetMapping("/api/members")を要求｜合意したPOSTと旧一覧GET廃止を照合｜直接変更｜V｜test/build.test.mjs:73｜旧注釈の存在を合格条件としている｜未判定｜中｜T43｜試験｜契約GETは残し一覧GETの残存を検出
07｜R06｜ビルド回帰｜Vue経路｜fetch開始文字列だけ検査｜POST・本文・経路も照合｜直接変更｜V｜test/build.test.mjs:72｜同一URLなら旧検査はGETでも通り、URL変更なら不一致｜未判定｜中｜T44｜試験｜条件が本文でなくURLに出る場合やGETへの退行を検出
07｜R07｜配布｜VueとJAR｜main.ts→Members.vue→distをwith-uiでstaticへ同梱｜新版UIとAPIの組合せを確認｜間接影響｜V｜modern/main.ts:1–4、modern/pom.xml:70–84、BUILD.md「構成」、test/build.test.mjs:59–79｜既存の旧UIはGETを呼ぶためAPIだけ入れ替えると照会不能｜中｜中｜T45｜配布｜型検査、配布物の画面・API版、キャッシュ済み旧画面の再読込と切戻しを照合
07｜R08｜モデル回帰｜権限・表示比較｜legacyScreenとscreenが1行を検査｜維持｜変更不要｜V｜model.mjs legacyScreen・screen、run.mjs:137–142、test/lab.test.mjs:132–142、evidence.json steps[7]｜両者は検索通信をせず、モデルの既存権限比較だけではPOSTの合格を示せない｜重大｜高｜T46｜試験｜旧00001234→新000000001234、1005、権限差なしを別途実画面でも比較
02｜R09｜保存証跡｜比較対象｜モデル・run・旧仕様・合成CSVの4ファイルがinputSha256対象｜既存証跡維持｜変更不要｜V｜run.mjs:165–168、test/lab.test.mjs:158–169、README.md「再現」｜Vue・Java・検索試験はこのハッシュに含まれない｜未判定｜中｜T47｜試験｜既存steps・入力ハッシュを保持し検索の新証跡を分ける
07｜R10｜比較候補｜未適用資料｜案1はoldExact＋newPrefix、案2はnewExact単独、案3はcurrentPrefix｜原比較を保存しLK-07は別判定｜変更不要｜P｜proposals/README.md、compare.mjs search・compare、results.json decision=pending、test/proposals.test.mjs:11–41,87–95｜旧新両方の完全一致POSTを採用済みの案はない。13検索・14受信の保存比較は刷新画面を呼ばない｜未判定｜中｜T48｜試験｜oldExact・newExactの期待を参照し、現行比較表と受信試行を上書きしない
07｜Q01｜業務判断｜表示と入力のゼロ｜旧仕様は省略可、実装・モデルはゼロ保持｜旧帳票の省略表記への案内を決定｜未調査｜V｜legacy/spec.md:3、legacy/members.jsp:14、stories.json LAB-US-01・07、evidence.json steps[1,7]｜固定幅維持なら「1234」は照会不可、省略許容なら旧8桁完全一致の条件再審議。自動補完は採用しない｜重大｜保留｜T49｜業務責任者｜省略済み帳票の有無・確認手段、期限、対応なしの照会先を確認
07｜Q02｜業務判断｜公開範囲｜旧仕様は法人内全員、現行実装は同一支店・許可ロールのみ｜実装上の制限を維持して比較｜未調査｜V｜legacy/spec.md:5、legacy/LegacyMembers.java:21–31、model.mjs screen、evidence.json steps[1]｜現行ならA・02からA・01は不可。法人内全公開なら結果が変わり、権限変更を別途要判断｜重大｜保留｜T50｜業務責任者｜正式な支店・ロール別範囲を確認するまで拡大しない
07｜Q03｜画面仕様｜照会契機｜現行は入力に即応｜明示送信か完全入力時照会か未定｜未調査｜V｜modern/Members.vue:6–8、proposals/README.md「決めること」｜自動なら9桁目入力前に8桁を誤確定し得る。明示送信なら確定前の通信なし｜重大｜低｜T51｜業務・画面｜未選択・誤選択・貼付け・再検索の操作と案内を合意
07｜Q04｜API仕様｜本文と応答形式｜会員一覧はList<Row>、既存OpenAPIは契約照会だけ｜POSTのURL・媒体型・フィールド名・エラー未定｜未調査｜V｜modern/MemberApplication.java:24–38、modern/contracts.openapi.json paths｜0/1配列なら既存表示を流用可能、単体形式なら配列判定と表示を改修｜中｜低｜T52｜API・画面｜不正入力、該当なし、未認証・拒否、障害のHTTP状態とメッセージを合意。契約照会の状態を流用と断定しない
07｜Q05｜認証基盤｜POST許可｜認証済みセッション供給は検証環境側｜実設定不明｜未調査｜V｜BUILD.md 手順6、INTEGRATION.md「事前確認」｜セッション供給・POST保護・経路制限次第で追加統合が必要｜重大｜低｜T53｜認証・運用｜セッション失効とPOST保護設定、本文や番号をログに残さない運用を確認
02｜Q06｜DB運用｜実権限｜接続設定は読取ユーザー変数のみ｜member_mappingの実参照可否不明｜未調査｜V｜modern/application.properties:4–6、BUILD.md 手順5｜許可済みなら追加不要、不可なら旧指定経路が停止。権限設定・稼働DDLは対象資料外｜中｜低｜T54｜DB管理者｜対象版・読取権限・対応整合の確認。検索からの修復や権限拡大はしない
07｜Q07｜配布｜別利用者と互換性｜許可範囲の画面利用箇所はMembers.vue｜一覧GET廃止の外部波及不明｜未調査｜V｜modern/Members.vue:19、BUILD.md「構成」｜別リポジトリ、生成クライアント、利用台帳・運用ログは対象外。利用者ありなら同時移行が必要｜中｜低｜T55｜運用｜利用者一覧・適用日・配布順・復旧手順の確認
07｜Q08｜ビルド｜追加ファイル｜MavenはJava3ファイルを列挙、tsconfigも対象固定｜分割方針未定｜未調査｜V｜modern/pom.xml:43–59、modern/tsconfig.json include、test/build.test.mjs:23–28,68–69｜既存ファイル内で完結なら定義維持、新Javaファイル追加ならinclude改訂必須。TS対象変更時も静的期待を点検｜未判定｜中｜T56｜開発｜新規DTO・検索契約ファイルの配置と成果物への収録方針を確認
02｜Q09｜実連携｜外部接続と帳票現物｜保存値はモデルのみ｜外部仕様の変更なし、実運用は未確認｜未調査｜V｜stories.json LAB-US-02 unverified、README.md「会員番号改修」、INTEGRATION.md §3・5｜外部受信先、実帳票、Office・PDF、運用例外記録は対象外。表示・受領・同時採番の実績を保証できない｜重大｜低｜T57｜帳票・連携｜管理者保有の対象版・現物・受領記録で例外を照合

## T40　画面境界の比較案

B00　Vのtest/search.test.mjs:36–67が対象とするA・01の閲覧可能な2人で比較。左から旧JSPの式、現行Vueの式、LK-07旧指定、新指定。現行Vueは事前に全件取得済み。新案の不正・途中入力は照会を抑止し表示を消す想定で、API直接入力時にも会員を返さない。実ブラウザーの入力抑止は未確認。
B01　空欄 → 2件／2件／候補なし／候補なし。Pのresults.json searches[0]は新規1件追加のため現行方式3件で別母集団。
B02　部分0000 → 旧00001234のみ／新2件／候補なし／候補なし。test/search.test.mjs:52。
B03　旧8桁00001234 → 旧00001234／新000012340000／新000000001234だけ／桁不足で非表示。test/search.test.mjs:64–65。
B04　新12桁000000001234 → 式は0件／新000000001234／超過で非表示／新000000001234だけ。旧JSPはmaxlength=8で式とは別に貼付け確認。test/search.test.mjs:54。
B05　9桁000012340 → 式は0件／新000012340000に前方一致／超過で非表示／桁不足で非表示。modern/Members.vue:8、legacy/members.jsp:24からの推定。
B06　13桁0000000012345 → 式では0件／0件／超過で非表示／超過で非表示。先頭12桁が実在番号なので貼付け時に短縮一致しないこと。test/search.test.mjs:55。
B07　全角０ → 0件／0件／非表示／非表示。半角以外を含む8・12桁、前後空白、nullは照会不可も確認。test/search.test.mjs:55、test/proposals.test.mjs:20–23。
B08　有効長だが未登録の旧77777777・新777777777777 → 対応する現行式も新案の該当モードも0件、直前の結果が消えること。legacy/members.csv、test/search.test.mjs:36–41、proposals/results.json searches[5]。
B09　同じ完全入力でunknown → 旧・現行ともモデルでは0件、各Javaは許可外ロール403。新案は両モードで拒否し非表示。reader・approverは閲覧のみ、clerkは更新可。test/search.test.mjs:43–49、legacy/LegacyMembers.java:24–26、modern/MemberApplication.java:32–37。

## 引き継ぎ

H01　LK-07（LAB-US-02・07）版V。U01–D03で画面→API→DB、N01–N17で独立経路、R01–R10で回帰・配布を静的照合済み。各行に根拠と試験候補を記載。実装・データ変更、試験実行なし。
H02　未調査の起点はQ01–Q09。業務責任者が旧仕様との差と採否・適用条件、画面・API担当が境界契約、DB・認証・運用担当が実環境と利用者を確認し、試験担当が承認範囲でT01–T57を計画。再開時は版と前提を照合し、差があれば該当経路と下流を再判定。実行状況不明の試験は担当へ確認。

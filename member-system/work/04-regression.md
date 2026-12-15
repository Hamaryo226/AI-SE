# 04　旧番号照会と日次連携の回帰検証

青凪設備サービス協同組合（架空） ｜ 2026年12月14日 ｜ 資料第0.1版  
[指摘と判断](04-findings.md) ／ [試験正本](../acceptance.xlsx) ／ [詳細設計](../03-detail-design.md) ／ [試験計画](../04-acceptance.md)

## 1　先に固定した期待値

参照元は「受入試験」F・G列、「移行原票」B6:G9、D01 13–18、D02 33–58、D05 113–136、D06 146–151、P01 13–15。照会処理の戻り値や工程03の合否から正解を作らない。次の4行は独立した検査用の値として扱い、旧CSV 2–5行とも共通項目を照合する。

|法人・支店|旧番号|新番号|契約|現月額|
|---|---|---|---|---:|
|A・01|00001234|000000001234|K0001|1,005円|
|A・02|00000001|000000000001|K0002|8,499円|
|B・01|00001234|000000001234|K0003|5,000円|
|B・02|99999999|000099999999|K0004|1,100円|

- **F03〜F05／T07〜T14（12〜19行）**　指定種別・固定桁の完全一致。T07にだけA・01のK0101を追加し、旧 `00001234` で先頭一致の新 `000012340000` を返さない。A・02の同旧照会と未登録は同じ404。形式不正400・照会なし、権限不足403、自店旧行の対応・支店・契約不整合409、取得不能503。契約に旧8桁は400。旧額だけが違うときは新表の現額。両段階で認可し別契約を結び付けない。画面では後着を無視し最新失敗で全消去。
- **F10〜F11／T28〜T32（33〜37行）**　新規保留と同額交換は別の複製。T28は4候補・1保留で新規本文なし。T30は4件15,604円にA・01のK0005（旧 `00005678`、新 `000000005678`、1,005円）だけを追加。原票と旧新の会員表を固定し、Aの対応2行の新番号だけを交換。前後ともAは3件10,509円、Bは2件6,100円、全5件16,609円、対象2件2,010円。契約差は0→2件、K0001とK0005が逆転する。照会は両件409を期待。候補作成時と直前のどちらでも全法人の引渡し不可。経路交換・3表同時欠落でも停止。

## 2　照会の実測

2026年12月14日、Node.js v24.22.3、架空データ、ローカルのメモリー内。業務・照会、連携設計、試験品質の3担当が工程03と独立して検証。以下は主担当も再確認した結果。POST・GETは順に `lookupLegacy` とその戻り値の `getContract` を指し、数値は関数のstatus。画面表示・実通信は未確認。

**保存版**　2ファイルの構文検査が成功。通常実行は終了値0、TAP 1..74、異なる試験名74、成功74、失敗・取消・skip・todo各0。独立担当の再実行とも一致。以下の追加試行、旧モデル、同じ試験の再実行は分母に足さない。

|正本ID（行）|期待との対照・実測。番号は通常実行のTAP通番|残る検証|
|---|---|---|
|T07（12）|1。A・01のreaderでK0101を先頭に置いてもK0001のみ。新番号は12桁、fee=1005、renew=false。旧Vueの式とは結果が異なる。|実画面、旧一覧の遮断|
|T08（13）|7〜19。7桁、全角、数値、空、余分な法人等で400のみ。読取を禁じたProxyにアクセスなし。|生JSONのキー重複・文字コード、415、SQL実行回数|
|T09（14）|画面順序は未実施。66・73で2つの参照の独立性を確認。|後着の成功・失敗、最新失敗で全消去、申請抑止|
|T10（15）|20。Aの対応欠落で409、Bの同番は正常。35〜50・72の重複、支店差、契約差、由来欠損等も拒否。|実DB、利用者案内、内部理由の記録|
|T11（16）|21〜22。A・02から他支店と未登録はいずれも404のみ。A・01の対応欠落とも組み合わせた。|同じヘッダー・空本文・案内|
|T12（17）|23〜33・67。失効相当・役割不足等は403。readerの申請可否はfalse。|実認証、readerの直接申請403・更新0、拒否監査|
|T13（18）|2〜5。旧照会後に返った同一の新12桁をA・Bで使い、各法人の正しい契約と現額。|新番号から始める照会、単独GET、表示|
|T14（19）|34・67。認可済みで旧8桁を契約取得に直接渡すと400。未認可は403を優先。|実際のパス解釈と単独GET|

補足案T62〜T72の一部。51〜53、54〜66、68〜74では旧額と異なる現額0円・上限、読取不能503、利用者・世代・所属差403、契約・版差409、他店への移動404、読取専用切替による参照失効を再確認。権限はB02 41–55と工程02 §3の案を仮定した。

### 入力と所属を変えた判定表

|複製・照会元|旧番号|03の結果|意味|
|---|---|---|---|
|T07 A・01|00001234|200 → K0001／1,005円|旧Vueの前方一致式はK0101の行だけを選択（R04-04）|
|同じT07 A・01|12340000|200 → K0101／3,000円|この旧証なら本当に別契約。新番号は000012340000|
|T07 A・02又はB・01|12340000|404|A・01だけが対象|
|基準 B・01|00001234|200 → K0003／5,000円|A・01と旧新番号が同じでも別契約が正しい|
|基準 A・02|00001234 又は 77777777|404|先頭行や別支店に代替しない|
|基準 A・02|00000001|200 → K0002／8,499円|自支店の正しい旧証|
|T28 A・01|00001234|200 → K0001／1,005円|新規K0102の末尾も同じ。新規行には結合しない|

- **所属と役割**　A・B・C × 01・02・03 × 6役割 × 旧5番号 × 読取専用2状態の540試行。200が24、403が270、404が246。成功時は会員・契約の両本文と申請可否が一致。入力表の変更0。C・03は形式上有効な対象行なしの例で、セッションの発行可否は試していない。
- **再認可**　別の5件複製でBの現額をAと同額にし、A・01 readerの成功後、法人・支店・役割・利用者・認証世代・パスを変えた288試行。200が1、400が64、403が220、404が2、409が1。元の認証とパスが両方一致した場合だけK0001。元の参照でBに切替えると403、同店のK0005にパスだけ替えると409。
- **コードの流れ**　[試験](03-lookup/lookup.test.mjs) 6–47の入力生成から[照会](03-lookup/lookup.mjs) 12–59、62–98を追跡。認可・形式検査 → 自店旧行 → 法人内の正逆一意性 → 新行・由来・契約・現額 → 返却idを渡す契約再取得 → 再認可・対象再照合 → 両本文の厳密比較。試験の明示的な異常入力を除き正解idを契約取得に注入していない。T07の期待値は検査側だけで使用。試験の例外握り潰し、期待の自動更新、選択スキップは見当たらない。工程03の呼出し元はローカル試験まで。実S01へは未接続。

## 3　T30の検算と引渡し判定

R04-01、F11・D05 128–130、正本35行、[工程02追加案](02-changes.md) T68・T74。独立原票の法人＋旧番号を起点に、対応した新番号の所属・契約・現額を突き合わせた。`scenarios.json` のT30.addだけを基準4件に追加。正解5行は§1から独立に転記し凍結。対応2行の新番号以外が不変であることを検査した。

|法人・支店／旧番号|原票・交換前の新番号／契約|交換後の新番号／新行の契約|現月額 前＝後|契約差|
|---|---|---|---:|---|
|A・01／00001234|000000001234／K0001|000000005678／K0005|1,005円|不一致|
|A・02／00000001|000000000001／K0002|000000000001／K0002|8,499円|なし|
|B・01／00001234|000000001234／K0003|000000001234／K0003|5,000円|なし|
|B・02／99999999|000099999999／K0004|000099999999／K0004|1,100円|なし|
|A・01／00005678|000000005678／K0005|000000001234／K0001|1,005円|不一致|

1. **合計は一致**　旧モデルの候補から再集計。A 3件10,509円、B 2件6,100円、計5件16,609円、交換ペア2件2,010円で前後差0。K0001由来の本文は `000012340000001005` から `000056780000001005` へ、K0005由来は逆へ。法人付き本文を旧番号順に突き合わせても同じ。
2. **契約は不一致**　0→2件。差異はK0001とK0005で、交換1操作を1件とは数えない。旧モデルの候補はREADY 5→5。初回移行用の別関数ではexternal差0→2。03は照会前の交換で両方409、正常照会後・契約取得前の交換でも両方409。版を据え置き、実データの比較だけで検出できるか試した。
3. **引渡し不可**　新方式は設計評価。作成前の複製では新規確定を全法人で止める。凍結後の複製では正常時の控えを保全し、使用・上書き・引渡しを禁止する。どちらもBを含め引渡し0が必要。正常時も他の条件と承認が必要。§6の保存用コピーは比較用で、実バッチの凍結機能、停止件数、排他、模擬先の受領は未実測。

**全置換**　同じ5件についてA内3! × B内2! の12通りを調べた。旧モデルは60件全てREADY。法人付き本文が正常時と全て一致したのは正常とT30の2通り。03で照会時、正常照会後の契約取得時それぞれ60件中、対応変更36件は409、残る24件は200で原契約と一致。部分的な照会成功を日次の引渡し許可に使わない。

|周辺条件|旧参考モデル又は03の観測|新方式で残る確認|
|---|---|---|
|T28・T29|新規のみHOLD、理由ID_MAP_REQUIRED、recordなし。既存4 READY。K0001は18桁、上限は `000012349999999999`。|保留の本文NULL保存、候補・保留内訳、再実行|
|T31・T76案|R04-02の誤経路で受理。同番同額なら本文だけでは区別不能。|凍結後の経路交換を検知し、模擬先の受領0。送出元の確認|
|T32・T74案|R04-03の3表欠落では3 READY、固定原票との差はK0001。対応行だけの欠落はHOLD。|過不足の両方向検査、作成前・直前の全法人停止|
|T33〜T35|AのR-01はRECEIVED→REPLAY、末尾変更でCONFLICTING_REPLAY、原文再入力はREPLAY。17桁・非数字・未対応を拒否し同じ受付で正常行を新規受理。|台帳の永続件数、隔離、競合と再起動後の履歴|

D05 131–136のUNKNOWN時の再送抑止、O01自身の契約不一致時の公開停止も設計確認まで。対応交換だけでO01の結合元に差が出るとは限らない。

## 4　比較漏れと前提条件を分けた検証

**R04-06**　基準のA・01 reader。各行を別の複製で試した。負対照はメモリー上で比較を一つだけ外した変種。正しい保存版の試験数と各変種の成績を合算しない。

|検査用の変更|現行で照会前／契約取得前に変更|外した比較|変種での照会→契約取得|変種で既存試験|
|---|---|---|---|---|
|新表のK0001とK0002の契約欄のみ交換|409／409|current.contract|200→200 K0001|74/74|
|由来の支店だけ99|409／409|origin.branch|200→200 K0001|74/74|
|由来の旧番号だけ01010101|409／409|origin.legacyId|200→200 K0001|74/74|
|由来の新番号だけ111111111111|409／409|origin.memberId|200→200 K0001|74/74|

比較の変更を検出できる対照として、由来の契約、再認可時の役割・法人、新行の支店も一つずつ外した。各73成功・1失敗、終了値1。全8通りで取消・skip・todo各0。前表の4変種は終了値0で、試験の検出力が不足している。変更した実装は保存していない。

**R04-05**　別の5件で対応表の新番号、旧表の契約、新表の契約、由来の旧番号を2件間で独立に交換する16通り×旧証2件。照会前は200が4（正常2、誤契約2）、409が28。誤契約は新表の契約以外の3項目を同時交換したときだけ。照会後に変更した場合は正常2が200、変更30が409。検査用原票は全試行で不変。

**R04-07**　同じ参照で1,005→1,006→1,005円とし版据置で200、版を進めると409。Bのみ変更して共通版を進めてもAは409。呼出し元のデータ一式を別オブジェクトに置換し版を進めると、新照会1,006円に対し元の参照は200・1,005円。正当な現額変更と対応欠落は同じオブジェクト内ならいずれも409のみ。内部理由の記録・伝達は未実装。

## 5　対象版と再実行

[工程03報告](03-result.md) 42–51の保存版4点とSHA-256一致。旧参考モデルは現行03の旧リビジョンではない。工程03の初版・初回試験、当時の独立試行のコードは保存されていないため、当時の失敗数や変更差分は再現不能。今回は保存版に対する再試験、同じ入力での旧方式との対照、比較を外した変種での検出確認を行った。

```text
2fef92712dc0f0423238bf6379c08f25de2996d91713732baedb5482e3bbf61b  acceptance.xlsx
14107d647f4461b41d58835f34e788b79c7d38f954fd755d81a356bdcfe78106  scenarios.json
d74b81d4aec68b166024c7cc73b2dbc3136c8903f3ad06784060db21d536dfdc  work/01-backlog.md
8f3caf94ed7a64959d10d2ff6ddf1246732202e34c9a78f375cf7b85d975b5d5  work/01-review.md
556eeff3493f28e6dc9dce80e751a3d59a4de6ed06368251d5685191a571288f  work/01-trace.md
8db675aae45f48faaa21cedfddc147b85bffa90cb6c23acbc1e3befd76a4ce01  work/02-changes.md
26c864c70732ef1baa391c86e584f6e571a0d548aeaf2eca6f06156c22f59ea6  work/02-design.md
158231c64ffa6b4ce4d92ca123be2889913445313d7bf54ac204c48f1b8f0540  work/03-result.md
9767dd009cbd029799b9f5fddf32d609eaeb542c71237dc237fa3e2f4f049374  work/03-lookup/lookup.mjs
50fff30e77a4ebc8cd540219ba5d970e10e2c0fa5489900ee96a6d6e913bed7e  work/03-lookup/lookup.test.mjs
da9c38cc3ec6a5d25ab909272e5d4f568d477f41a68d4ea73efc7e2214c0e38b  ../ridge/lab/model.mjs
77759e0c7fe3002e0ee05026ec701feb130bb9346e9c50c7f13e5379ea6b5712  ../ridge/lab/modern/Members.vue
8aaf5d16c0d7798eea3387bcc0128bc56b29da8cb9d3bc68b45fff36446f1d80  ../ridge/lab/legacy/members.csv
```

AI-SEルートから次を実行。Node.js 24の標準機能とローカルのファイルのみ使用した。最後の検算は記録時点の観測を固定するため、既存試験の見逃しや前提を外した場合の誤りも再現できたときに「04 検算完了」となる。改善後は上記の期待する業務結果で判定し、履歴は上書きしない。

```sh
cd member-system
node -v
node --check work/03-lookup/lookup.mjs &&
node --check work/03-lookup/lookup.test.mjs &&
node --test --test-reporter=tap work/03-lookup/lookup.test.mjs &&
awk '/^```js$/ {p=1; next} /^```$/ && p {exit} p' work/04-regression.md | node --input-type=module
```

Excel「受入試験」52件は一意、H列は全て未実施。I〜O列の実績記入なし。Q01〜Q08も未決。正式受入、Java・Vue・PostgreSQLの結合、実認証・HTTP、実機操作、日次処理、永続監査、性能・復旧は未確認。人間の判断欄は変更していない。次に必要な対処・再試験は[指摘一覧](04-findings.md)を参照。

## 6　再現用コード

```js
import { deepStrictEqual as eq } from 'node:assert';
import { readFileSync } from 'node:fs';
import { lookupLegacy as lookup } from './work/03-lookup/lookup.mjs';
import { NumberMap, partnerRecord, ImportLedger, reconcile } from '../ridge/lab/model.mjs';
const s = JSON.parse(readFileSync('scenarios.json'));
const fixed = Object.freeze([
  ['A','01','00001234','000000001234','K0001',1005],
  ['A','02','00000001','000000000001','K0002',8499],
  ['B','01','00001234','000000001234','K0003',5000],
  ['B','02','99999999','000099999999','K0004',1100],
  ['A','01','00005678','000000005678','K0005',1005]
].map(Object.freeze));
const tuple = r => [r.tenant,r.branch,r.legacyId,r.memberId,r.contract,r.feeYen];
eq([...s.baseline,s.T30.add].map(tuple),fixed);
const copy = structuredClone;
function make(test) {
  const rows = copy(s.baseline);
  if (test) rows.push(copy(s[test].add));
  if (test === 'T07') rows.unshift(rows.pop());
  const migrated = rows.filter(r => r.legacyId !== null);
  return {
    revision:1, readOnly:false,
    legacy:migrated.map(({memberId,...x}) => x),
    mappings:migrated.map(({tenant,legacyId,memberId}) => ({tenant,legacyId,memberId})),
    members:rows.map(({legacyId,...x}) => x),
    origins:rows.map(({feeYen,...x}) => x)
  };
}
const actor = (tenant='A',branch='01',role='reader') =>
  ({tenant,branch,role,userId:'audit',generation:1});
const a = actor(), num = '00001234';
const post = (d,u=a,number=num) => lookup(d,u,{mode:'legacy',number});
const get = (p,u=a) => p.getContract(u,p.body.id);
function check(d,u,n,want) {
  const p = post(d,u,n);
  if (typeof want === 'number') return eq(p,{status:want});
  const [,,,memberId,contract,feeYen] = want;
  eq(p.status,200);
  eq(p.body,{id:memberId,fee:feeYen,renew:u.role==='clerk' && !d.readOnly});
  eq(get(p,u),{status:200,body:{memberId,contract,feeYen}});
}
const count = (out,k) => out[k]=(out[k]??0)+1;
const t7 = make('T07');
eq(t7.members.filter(r => r.tenant==='A' && r.branch==='01' &&
  r.memberId.startsWith(num)).map(r=>r.contract),['K0101']);
check(t7,a,num,fixed[0]);
check(t7,a,'12340000',['A','01','12340000','000012340000','K0101',3000]);
for (const u of [actor('A','02'),actor('B')]) check(t7,u,'12340000',404);

const scope = {}, roles = ['reader','clerk','approver','billing','operator','x'];
for (const t of ['A','B','C']) for (const b of ['01','02','03'])
for (const role of roles) for (const ro of [false,true])
for (const n of [num,'00000001','99999999','00000000','77777777']) {
  const d = make(), u = actor(t,b,role);
  d.readOnly = ro;
  const before = copy(d);
  const hit = fixed.slice(0,4).find(r=>r[0]===t && r[1]===b && r[2]===n);
  const want = roles.indexOf(role)<3 ? (hit??404) : 403;
  check(d,u,n,want);
  eq(d,before);
  count(scope,Array.isArray(want)?200:want);
}
eq(scope,{200:24,403:270,404:246});

const again = {};
for (const tenant of ['A','B']) for (const branch of ['01','02'])
for (const role of ['reader','approver','billing']) for (const generation of [1,2])
for (const userId of ['audit','other'])
for (const path of ['000000001234','000000005678','000000000001','888888888888',num,null]) {
  const d = make('T30');
  d.members[2].feeYen = 1005; // 再認可専用、T30本体とは別
  const p = post(d), u = {tenant,branch,role,generation,userId};
  const ans = p.getContract(u,path);
  const status = role==='billing'?403 : path===null || path===num?400 :
    tenant!=='A' || branch!=='01' || role!=='reader' || generation!==1 || userId!=='audit'?403 :
    path==='000000001234'?200 : path==='000000005678'?409 : 404;
  eq(ans,status===200 ? {status,body:{memberId:path,contract:'K0001',feeYen:1005}} : {status});
  count(again,status);
}
eq(again,{200:1,400:64,403:220,404:2,409:1});
console.log('scope',scope,'GET',again);

// T30 同額交換と全置換
function inspect(d) {
  const map = new NumberMap(d.mappings);
  const out = d.members.map(r => {
    const p = partnerRecord(r,map);
    eq(p.state,'READY');
    eq(/^[0-9]{18}$/.test(p.record),true);
    return [r.tenant,r.branch,p.record.slice(0,8),r.memberId,r.contract,Number(p.record.slice(8))];
  });
  const totals = ['A','B','*'].map(t=>{
    const rows = out.filter(r=>t==='*' || r[0]===t);
    return [rows.length,rows.reduce((v,r)=>v+r[5],0)];
  });
  eq(totals,[[3,10509],[2,6100],[5,16609]]);
  const actual = fixed.map(([t,,n])=>out.find(r=>r[0]===t && r[2]===n));
  const diff = fixed.flatMap((r,i)=>r[4]===actual[i][4]?[]:[[r[4],actual[i][4]]]);
  const lines = actual.map(([t,,n,,,fee])=>t+'/'+n+String(fee).padStart(10,'0'));
  const src = d.legacy.map(({legacyId,...r})=>({...r,memberId:legacyId}));
  const initial = reconcile(src,d.members,d.mappings).differences;
  return {actual,diff,lines,initial};
}
function swap(rows,key,i=0,j=4) {
  [rows[i][key],rows[j][key]] = [rows[j][key],rows[i][key]];
}
for (const phase of ['作成前','凍結後']) {
  const d = make('T30'), before = copy(d);
  const clean = inspect(make('T30'));
  eq(clean.actual,fixed);
  eq(clean.initial,[]);
  const saved = phase==='凍結後' ? copy(inspect(d)) : null;
  swap(d.mappings,'memberId');
  const expected = copy(before);
  [expected.mappings[0],expected.mappings[4]] = copy(s.T30.replaceMappings);
  eq(d,expected);
  const x = inspect(d);
  eq(x.lines,clean.lines);
  eq(x.diff,[['K0001','K0005'],['K0005','K0001']]);
  eq(x.initial,[['external','A/000000001234'],['external','A/000000005678']]);
  if (saved) eq(saved,clean);
  console.log(phase,x.diff,x.lines);
}
const perm = xs => xs.length ? xs.flatMap(i=>perm(xs.filter(j=>j!==i)).map(p=>[i,...p])) : [[]];
let same=0;
const afterPost={}, afterGet={};
for (const A of perm([0,1,4])) for (const B of perm([2,3])) {
  const d = make('T30'), baseline = inspect(d);
  const refs = fixed.map(([t,b,n])=>post(d,actor(t,b),n));
  const idx = [A[0],A[1],B[0],B[1],A[2]];
  d.mappings.forEach((r,i)=>r.memberId=d.members[idx[i]].memberId);
  const x = inspect(d);
  if (x.lines.every((line,i)=>line===baseline.lines[i])) same++;
  fixed.forEach((row,i)=>{
    const [t,b,n,memberId,contract,feeYen] = row, u = actor(t,b);
    const ok = idx[i]===i;
    check(d,u,n,ok?row:409);
    const g = get(refs[i],u);
    eq(g,ok?{status:200,body:{memberId,contract,feeYen}}:{status:409});
    count(afterPost,ok?200:409);
    count(afterGet,g.status);
  });
}
eq(same,2);
eq(afterPost,{200:24,409:36});
eq(afterGet,afterPost);
console.log('same',same,'POST',afterPost,'GET',afterGet);

// 旧方式の周辺条件
const output = d => d.members.map(r=>partnerRecord(r,new NumberMap(d.mappings)));
const fresh = make('T28'), lost = make();
lost.mappings.shift();
const hold = {state:'HOLD',reason:'ID_MAP_REQUIRED'};
eq(output(fresh).map(r=>r.state),['READY','READY','READY','READY','HOLD']);
eq(output(fresh)[4],hold);
eq(output(lost)[0],hold);
check(lost,a,num,409);
check(fresh,a,num,fixed[0]);
check(fresh,actor('B'),num,fixed[2]);
const base = make(), line = output(base)[0].record;
eq(line,'000012340000001005');
const book = d => new ImportLedger(new NumberMap(d.mappings));
const ledger = book(base);
const wrong = ledger.receive('B','R-01',line);
eq(wrong,{state:'RECEIVED',tenant:'B',memberId:'000000001234',feeYen:1005});
eq(ledger.receive('B','R-01',line),{state:'REPLAY'});
eq(ledger.receive('A','R-01',line).state,'RECEIVED');
const tie = make();
tie.members[2].feeYen = 1005;
eq(output(tie)[2].record,line);
eq(book(tie).receive('B','R-01',output(tie)[2].record),wrong);
console.log('HOLD / route',wrong);

import { throws } from 'node:assert/strict';
const max = make();
max.members[0].feeYen=9999999999;
eq(output(max)[0].record,'000012349999999999');
const gap = make();
for (const table of [gap.legacy,gap.mappings,gap.members]) table.shift();
eq(output(gap).map(r=>r.state),['READY','READY','READY']);
eq(fixed.slice(0,4).filter(r=>!gap.members.some(m=>m.contract===r[4])),[fixed[0]]);
check(gap,a,num,404);
const valid = book(base);
const accept = x=>valid.receive('A','R-01',x);
eq(accept(line),{state:'RECEIVED',tenant:'A',memberId:'000000001234',feeYen:1005});
eq(accept(line).state,'REPLAY');
throws(()=>accept(line.slice(0,-1)+'6'),/CONFLICTING_REPLAY/);
eq(accept(line).state,'REPLAY');
for (const [bad,error] of [[line.slice(1),/BAD_FIXED_WIDTH/],['x'+line.slice(1),/BAD_FIXED_WIDTH/],
  ['77777777'+line.slice(8),/ID_MAP_REQUIRED/]]) {
  const b = book(base);
  throws(()=>b.receive('A','R-01',bad),error);
  eq(b.receive('A','R-01',line).state,'RECEIVED');
}

// 統合の前提を外した別試行。T30の固定表は変更しない
const pre={}, late={};
for (let mask=0; mask<16; mask++) {
  const d = make('T30'), refs = [0,4].map(i=>post(d,a,fixed[i][2]));
  if (mask&1) swap(d.mappings,'memberId');
  if (mask&2) swap(d.legacy,'contract');
  if (mask&4) swap(d.members,'contract');
  if (mask&8) swap(d.origins,'legacyId');
  [0,4].forEach((i,j)=>{
    const p = post(d,a,fixed[i][2]);
    if (mask===0 || mask===11) {
      const [,,,memberId,contract,feeYen] = fixed[mask===0?i:4-i];
      eq(p.body,{id:memberId,fee:feeYen,renew:false});
      eq(get(p),{status:200,body:{memberId,contract,feeYen}});
    } else eq(p,{status:409});
    const g = get(refs[j]);
    eq(g,mask===0?get(p):{status:409});
    count(pre,p.status);
    count(late,g.status);
  });
}
console.log('16 combinations',pre,late);
for (const scenario of ['戻す','戻して版更新','他法人の版更新','オブジェクト交換']) {
  let d = make();
  const p = post(d);
  if (scenario==='オブジェクト交換') {
    d = copy(d);
    d.members[0].feeYen++;
    d.revision++;
    eq(post(d).body.fee,1006);
  } else if (scenario==='他法人の版更新') {
    d.members[2].feeYen++;
    d.revision++;
  } else {
    d.members[0].feeYen++;
    d.members[0].feeYen--;
    if (scenario==='戻して版更新') d.revision+=2;
  }
  const g = get(p);
  if (scenario.includes('版更新')) eq(g,{status:409});
  else eq(g,{status:200,body:{memberId:'000000001234',contract:'K0001',feeYen:1005}});
  console.log(scenario,g.status);
}

for (const reason of ['改定','対応欠落']) {
  const d = make(), p = post(d);
  if (reason==='改定') d.members[0].feeYen++;
  else d.mappings.shift();
  eq(get(p),{status:409});
}

// 現行の4反例と比較条件の負対照。子プロセスだけで試験モジュールを読み替える
import { spawnSync } from 'node:child_process';
const file = './work/03-lookup/lookup.mjs';
const source = readFileSync(file,'utf8');
const changes = [
  [' || current.contract !== contract', d=>swap(d.members,'contract',0,1)],
  ['origin.branch !== branch || ', d=>d.origins[0].branch='99'],
  ['origin.legacyId !== legacyId || ', d=>d.origins[0].legacyId='01010101'],
  [' || origin.memberId !== memberId', d=>d.origins[0].memberId='111111111111'],
  [' || origin.contract !== contract'], [' || active.role !== role'],
  [' || active.tenant !== tenant'], [' || current.branch !== branch']
];
for (const [cut,edit] of changes) {
  eq(source.split(cut).length,2);
  const variant = source.replace(cut,'');
  if (edit) {
    const d = make(), p = post(d);
    edit(d);
    eq(post(d),{status:409});
    eq(get(p),{status:409});
    const alt = await import('data:text/javascript;base64,'+Buffer.from(variant).toString('base64'));
    const q = alt.lookupLegacy(d,a,{mode:'legacy',number:num});
    eq(q.status,200);
    eq(get(q),{status:200,body:{memberId:'000000001234',contract:'K0001',feeYen:1005}});
  }
  const run = spawnSync(process.execPath,['--input-type=module','--test-reporter=tap'],{
    encoding:'utf8',input:`
      import {registerHooks} from 'node:module';
      const url = new URL('${file}',import.meta.url).href;
      registerHooks({load:(u,c,next)=>u===url?
        {format:'module',shortCircuit:true,source:${JSON.stringify(variant)}}:next(u,c)});
      await import('./work/03-lookup/lookup.test.mjs');`
  });
  const stats = ['tests','pass','fail','cancelled','skipped','todo'].map(
    k=>Number(run.stdout.match(new RegExp('^# '+k+' ([0-9]+)$','m'))?.[1]));
  console.log(cut.trim(),run.status,stats);
  eq(run.status,edit?0:1);
  eq(stats,edit?[74,74,0,0,0,0]:[74,73,1,0,0,0]);
}
console.log('04 検算完了');
```

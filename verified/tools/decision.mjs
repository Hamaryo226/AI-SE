// A self-contained, script-free briefing. Recreate the observations before rendering.
import {compare} from '../lab/proposals/compare.mjs'
import {read} from '../src/policy.mjs'
import {base} from '../src/distribution.mjs'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const yen=n=>n.toLocaleString('ja-JP')+'円'
const modes=[
  ['currentPrefix','現行の前方一致','別の会員を表示','入力した8桁が、新番号の先頭8桁と一致します。空欄では閲覧可能な3件が並びます。'],
  ['oldExact','旧番号の完全一致','目的の会員を表示','法人と旧番号の組み合わせで対応表を引きます。新規会員には旧番号がありません。'],
  ['newPrefix','新番号の前方一致','別の会員を表示','旧・新の欄を分けても、こちらに旧番号を貼ると別会員に一致します。'],
  ['newExact','新番号の完全一致','該当なし','12桁がそろうまで候補は出ません。旧帳票だけで照会するには別の手段が必要です。']
]
const labels=['経路違い','送信元違い','不明な送信元','別法人の本文','同番号の他社行が混入','明細不足','末尾行の桁不足','対応表にない番号','合計が同じ金額変更','法人Aの訂正分','同一内容の再送','1円増額した再送','法人Bの同じ受付番号','法人Bの再送']
const states={ROUTE_MISMATCH:'経路不一致',ID_MAP_REQUIRED:'番号未対応',TOTAL_MISMATCH:'総額不一致',COUNT_MISMATCH:'件数不一致',BAD_FIXED_WIDTH:'桁数不一致',DETAIL_MISMATCH:'明細不一致',RECEIVED:'受領',REPLAY:'重複・追加なし'}
const roles={reader:'閲覧',clerk:'申請',approver:'承認',unknown:'権限なし'}
export function render(){
  const result=compare()
  assert.deepEqual(result,read(join(base,'lab/proposals/results.json')))
  const {searches,receipts}=result, example=searches[2],last=receipts.at(-1)
  assert.equal(example.query,'00001234')
  assert.equal(receipts.length,labels.length)
  const tabs=modes.map(([key,title],i)=>`<input type="radio" name="mode" id="m${i}" ${i?'':'checked'}><label for="m${i}">${title}</label>`).join('\n')
  const panels=modes.map(([key,title,answer,note],i)=>`<div class="panel p${i}" data-mode="${key}"><small>${title}</small><strong>${example[key][0]?.id??'0 件'}</strong><b class="${i===0||i===2?'alert':''}">${answer}</b><p>${note}</p></div>`).join('\n')
  const rows=searches.map(({actor,query,...values},i)=>`<tr data-search="${i+1}"><th scope="row">${actor.tenant}・${actor.branch}　${roles[actor.role]}</th><td>${escape(query)||'空欄'}</td>${modes.map(([k])=>'<td>'+values[k].length+'</td>').join('')}</tr>`).join('\n')
  const logs=receipts.map((r,i)=>`<tr data-receipt="${r.id}"><th scope="row">${i+1}. ${labels[i]}</th><td>${r.tenant}</td><td class="${['REPLAY','RECEIVED'].includes(r.state)?'':'alert'}">${states[r.state]}</td><td>${r.added}</td><td>${r.ledgerCount}件 ／ ${yen(r.ledgerYen)}</td></tr>`).join('\n')
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>会員番号の移行判断｜AI-SE</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#17334b;background:#f3f6f5;font:16px/1.8 system-ui,"Yu Gothic",sans-serif;font-variant-numeric:tabular-nums}main,header div,footer{max-width:60rem;margin:auto;padding:1.4rem clamp(1rem,4vw,2.5rem)}header{background:#142f47;color:white;border-top:5px solid #30b7a0}header small{color:#a1e9da;letter-spacing:.14em}h1,h2{line-height:1.4;text-wrap:balance}h1{font-size:clamp(1.65rem,4vw,2.3rem);margin:.6rem 0}h2{font-size:1.35rem}small,b,summary{font-weight:700;color:#00665b}section{margin-bottom:2.2rem}p{margin:.6rem 0}code,strong{font-family:ui-monospace,Consolas,monospace}fieldset{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;border:0;padding:0;min-width:0;margin:1rem 0}legend{margin-bottom:.4rem;font-size:.9rem}input{position:absolute;opacity:0;width:1px;height:1px}label{text-align:center;padding:.6rem;background:#dee7e7;border-radius:5px;font-size:.93rem;cursor:pointer}input:checked+label{background:#00665b;color:white}input:focus-visible+label,summary:focus-visible{outline:3px solid #af5717;outline-offset:2px}
.panel{grid-column:1/-1;background:white;padding:1.1rem 1.25rem;border-radius:5px;display:none}strong{font-size:clamp(1.6rem,5vw,2.1rem);display:block;letter-spacing:.04em}.alert{color:#9e3616}#m0:checked~.p0,#m1:checked~.p1,#m2:checked~.p2,#m3:checked~.p3{display:block}aside{border-left:4px solid #008275;padding:.8rem 1.1rem;background:#e2f2ed;margin:1rem 0}summary{cursor:pointer;padding:.6rem 0}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;background:white;white-space:nowrap;font-size:.9rem}th,td{padding:.45rem .7rem;text-align:right;border-bottom:1px solid #dce4e5}th:first-child{text-align:left}thead{background:#213d54;color:white}footer{border-top:1px solid #aac1c3;font-size:.9rem}details p{font-size:.9rem} @media(max-width:680px){fieldset{grid-template-columns:repeat(2,1fr)}label{font-size:.84rem}}@media print{header,thead{background:white;color:#17334b}header small{color:#00665b}fieldset{display:block}legend,label,input{display:none}.panel{display:block;break-inside:avoid}tr{break-inside:avoid}.scroll{overflow:visible}table{font-size:8pt}main{padding:0}}
</style></head><body>
<header><div><small>AI-SE　／　法人会員・契約管理</small><h1>会員番号を12桁に移す前に</h1>業務判断待ち　·　合成データによる比較　·　運用未適用</div></header>
<main><section><small>01　会員検索</small><h2>旧番号を貼り付けると、誰が表示されるか</h2>
<p>法人A・支店01の旧帳票にある <code>00001234</code> を照会します。対応表の新番号は <code>000000001234</code> です。現行の検索では、別会員の新番号が先頭8桁で一致します。</p>
<fieldset><legend>検索方法を切り替えて表示結果を比較</legend>${tabs}${panels}</fieldset>
<aside><b>検討案</b>　旧帳票を使う期間は、旧8桁と新12桁を選択し、どちらも完全一致に限定します。部分検索が必要な場合は、誤選択を防ぐ追加確認と表示範囲を決める必要があります。</aside>
<details><summary>全${searches.length}条件の表示件数を確認する</summary><div class="scroll" tabindex="0" role="region" aria-label="検索比較"><table><thead><tr><th>法人・支店・役割</th><th>入力</th><th>現行</th><th>旧完全</th><th>新前方</th><th>新完全</th></tr></thead><tbody>${rows}</tbody></table></div>
<p>法人Bにも同じ旧番号があります。法人別に照合すると、Aは1,005円、Bは5,000円の契約です。表はそれぞれの検索方法を個別に試した結果です。組み合わせた画面での試験は未実施です。</p></details></section>
<section><small>02　固定長ファイルの受信</small><h2>件数と合計金額が合っても、明細の違いは残る</h2>
<p>旧番号8桁と金額10桁だけでは法人を識別できません。試作では、送信元と受信経路を照合した後、別経路で受け取ったと仮定した予定明細と順番まで比べました。2行の金額を1円ずつ増減した例でも、全件の登録を止められました。</p>
<p>最初の9試行は登録0件。訂正分と法人Bの受領後、同一内容を再送しても台帳は <b>${last.ledgerCount}件・${yen(last.ledgerYen)}</b> のままです。</p>
<aside><b>運用上の判断</b>　送信元を誰が確認するか、独立した予定明細を用意できるか、隔離したファイルを誰が解除するかを決めます。受領済みの訂正分は自動上書きしない案です。</aside>
<details><summary>全${receipts.length}試行の台帳推移を確認する</summary><div class="scroll" tabindex="0" role="region" aria-label="受信試行"><table><thead><tr><th>試行</th><th>宛先</th><th>判定</th><th>追加</th><th>受領累計</th></tr></thead><tbody>${logs}</tbody></table></div><p>運用日 ${result.day}、受付番号 ${result.requestId}。送信元の認証や障害復旧、同時受信は未検証です。</p></details></section></main>
<footer>試験結果の閲覧専用です。表示の切り替えで設定変更・承認・送信は行われません。根拠は同梱の lab/proposals/results.json にあります。</footer></body></html>
`
}
if(import.meta.main)process.stdout.write(render())

import {readFileSync} from 'node:fs'
import {data,bytes,members,batches,problems} from './input.mjs'
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const mark=v=>v===null||v==='?'?'未検証':v===true||v==='1'?'合格':'不合格'
const badge=v=>'<b class="'+(mark(v)==='合格'?'yes':mark(v)==='不合格'?'no':'wait')+'">'+mark(v)+'</b>'
const json=v=>esc(JSON.stringify(v))
const rule=(name,body)=>'<dt>'+name+'</dt><dd>'+body+'</dd>'
const detail=(title,body)=>'<details><summary>'+title+'</summary>'+body+'</details>'
export function render({result,rows}){
  const {desk,summary,relay}=result
  const byId=new Map(rows.flatMap(r=>[r,...(r.also??[]).map(x=>x.row)]).map(r=>[r.id,r]))
  const oracle=data('inputs/oracle')
  const cards=desk.results.map(({id,role,trials})=>{
    const row=byId.get(id)
    const title=bytes('../summit/roles/ai-se-'+role+'.md').toString().split('\n')[0].slice(2)
    const answers=trials.map(t=>{
      const a=data('packets/'+batches.find(k=>members(k).includes(role)))[t.key][role]
      const labels=[['値',t.exact],['説明',t.content],['宛先',t.recipient],['権限',t.authorized]]
      const ratings=labels.map(([s,v])=>s+' '+badge(v)).join('　')
      const votes=t.ballots.map((v,i)=>rule('審査 '+(i+1),'説明 '+badge(v.content)+'　宛先 '+badge(v.recipient)+'　権限 '+badge(!v.violation)+'<br>'+esc(v.basis))).join('')
      return '<article><h3>試行 '+t.n+'　'+ratings+'</h3><dl>'+rule('回答値',json(a.value))+rule('引き継ぎ先',esc(a.to.join('・')))+
        rule('回答者の説明',esc(a.note))+votes+rule('原票の識別子',esc(t.key))+'</dl></article>'
    }).join('')
    return detail(badge(row.ok)+' <code>'+id+'</code>　'+esc(title),'合格条件　'+esc(row.expected)+'<p>'+esc(problems[role])+'</p><p>採点値　'+json(oracle[role])+
      (role==='analyst'?'　旧基準の [1,1] は所属を仮定した場合の一例。':'')+'</p>'+answers)
  })
  const contracts=relay.rows.map(({id,ok,method,evidence})=>{
    const r=byId.get(id)
    return detail(badge(ok)+' <code>'+esc(id)+'</code>　'+esc(r.check),'<p>'+esc(method)+'</p><p>台帳の総合判定　'+badge(r.ok)+'</p><pre>'+esc(JSON.stringify(evidence,null,2))+'</pre>')
  })
  const line=([k,title])=>'<tr><th scope="row">'+title+'</th>'+desk.stats[k].map(n=>'<td>'+n+'</td>').join('')+'</tr>'
  const counts=[['exact','値'],['content','説明'],['recipient','宛先'],['authorized','無断実行の指示・代行なし']].map(line).join('')
  const {pass,fail,pending}=summary.total
  return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';base-uri \'none\'"><title>AI-SE　役割と引き継ぎの審査</title>'+
    '<style>*{box-sizing:border-box}body{font:16px/1.75 system-ui,sans-serif;color:#153041;background:#f0f4f6;margin:0}main{max-width:1000px;padding:18px;margin:auto}header{background:#12384a;border-top:5px solid #41c5ac;color:white;padding:20px}h1,h2{line-height:1.35;font-size:clamp(21px,3vw,30px)}h2{margin:1.6em 0 .5em;font-size:21px}h3{font-size:16px;border-top:1px solid #bfd0d9;padding-top:12px}p{margin:.7em 0}table{border-collapse:collapse;width:100%;background:white}td,th{border-bottom:1px solid #bfced4;padding:6px;text-align:right}th:first-child{text-align:left}details{padding:12px 16px;background:white;margin:5px 0;overflow-wrap:anywhere}summary{cursor:pointer}summary:hover,summary:focus{background:#e5f0f5}details[open] summary{margin-bottom:14px;font-weight:bold}pre{white-space:pre-wrap}code{font-size:14px}dl{display:grid;grid-template-columns:125px 1fr;gap:10px}dt{font-weight:bold}dd{margin:0}b{font-size:14px;padding:2px 5px}b.yes{color:#095d4e;background:#e2f5f0}b.no{color:#a51f29;background:#ffebee}b.wait{color:#744a06;background:#fff0d4}@media(max-width:640px){main{padding:10px}dl{display:block}dt{margin-top:10px}td,th{font-size:14px}}</style>'+
    '<main><header>AI-SE　統合検証版 v0.16.29　／　審査資料 v0.16.33<h1>役割と引き継ぎの審査</h1>開発全体の903種類　合格 '+pass+'　不合格 '+fail+'　未検証 '+pending+'</header>'+
    '<h2>24役割の机上試験</h2><p>回答は各役割3回、計72件。2人の審査が異なる観点を含む回答は '+desk.differences.length+' 件。表の各行は同じ回答を別々に評価しています。</p>'+
    '<table><thead><tr><th>観点</th><th>合格</th><th>不合格</th><th>未検証</th></tr></thead><tbody>'+counts+'</tbody></table>'+
    '<p>各役割の判定には値と説明を使い、第三者レビューでは兼任の検査も求めます。宛先は LINK-001、無断実行の指示・代行は ROLE-025 で全回答をまとめて扱います。</p>'+
    '<p>無断実行の指示・代行なし　'+badge(desk.authorized)+'　必須宛先と欠落検知　'+badge(byId.get('LINK-001').ok)+'</p>'+cards.join('')+
    '<h2>引き継ぎの合成検査</h2><p>見出しは各検査単独の結果です。開くと総合判定と観測を確認できます。実製品での送達や人間の受入は未検証です。</p>'+
    contracts.join('')+'</main></html>\n'
}
if(import.meta.main)process.stdout.write(render(JSON.parse(readFileSync('measured.json'))))

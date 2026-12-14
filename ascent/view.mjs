import fs from 'node:fs'
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const state=v=>v===true?'合格':v===false?'不合格':'未検証'
const labels={continuity:'継続試験',business:'業務試験',run:'自動検査',review:'独立文書審査',replay:'原票再照合',pending:'未検証'}
export function filterRows(rows,{query='',skill='',result='',source='',changed=false,critical=false}){
  const terms=query.toLowerCase().trim().split(/\s+/)
  return rows.filter(row=>(!skill||row.skill===skill)&&(!result||row.result===result)&&
    (!source||row.source===source)&&(!changed||row.changed)&&(!critical||row.critical)&&
    terms.every(term=>row.text.includes(term)))
}
function diagnostic(r,business){
  if(!/^([KL]0[1-4])$/.test(r.id)||r.ok!==false)return []
  const lines=[]
  for(const [n,trial] of business.diagnostics.entries()){
    const c=trial[Number(r.id.at(-1))-1]
    if(r.states[n]!==false)continue
    const explain=([a,b])=>a+' と '+b
    const observations=[...c.inversions,...c.conflicts].map(x=>
      explain([x.a,x.b])+' の比較で最初に異なる列は '+({day:'希望日',contract:'契約',received:'受信時刻',id:'行ID'})[x.key]+
      '（'+x.values.join('、')+'）。'+(x.ahead?x.a:x.b)+' が優先。')
    if(c.extra.length)observations.push('候補に必要な行は '+c.missing.join('、')+'。誤って採用した行は '+c.extra.join('、')+'。')
    lines.push(['試行 '+(n+1)+'・条件 '+c.id,(c.sameCount?'候補数は一致。':'')+observations.join('')])
  }
  return lines
}
function ballotLines(r){
  if(!r.cases)return []
  const label=c=>({Y:'対象',N:'対象外','?':'確認'})[c]
  return r.cases.map((id,i)=>{
    const {index,expected,responses}=r.observations[i]
    return ['設問 '+index,id+'　期待 '+label(expected)+'　回答 '+[...responses].map(label).join(' ／ ')]
  })
}
export function render({summary,ledger,business}){
  const options=list=>list.map(v=>'<option>'+escape(v)+'</option>').join('')
  const fields=ledger.flatMap(item=>item.details.map(r=>{
    const reasons=r.explanations??r.ballots?.map(x=>x.reason)??[]
    const lines=[['試験ID',r.testId],['合格条件',r.releaseCriterion??r.pass],
      ...(r.releaseCriterion?[['旧基準（参考）',r.pass]]:[]),['判定の根拠',r.reason],['確認方法',r.method],
      ...diagnostic(r,business),...ballotLines(r),...reasons.map((s,i)=>[r.source==='business'||r.source==='continuity'?'根拠 '+(i+1):'審査 '+(i+1),s]),['要件・担当',r.requirement+'　'+r.owner],
      ['前回 v0.16.25',state(r.previous)],['同梱物 SHA-256',item.bundle]]
    const skill=item.name.slice(6)
    return '<details data-skill="'+escape(skill)+'" data-result="'+state(r.ok)+'" data-source="'+labels[r.source]+
      '" data-critical="'+r.critical+'" data-changed="'+(r.ok!==r.previous)+'"><summary><b>'+state(r.ok)+
      '</b><code>'+escape(skill)+' / '+escape(r.id)+'</code><span>'+escape(r.check)+(r.critical?'　<em>重大</em>':'')+
      (r.ok!==r.previous?'　<em>判定変更</em>':'')+'</span><small>'+labels[r.source]+'</small></summary><dl>'+
      lines.map(([k,v])=>'<dt>'+escape(k)+'</dt><dd>'+escape(v)+'</dd>').join('')+'</dl></details>'
  }))
  const {total,unique}=summary
  return `<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>AI-SE スキル審査台帳　v0.16.29</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f6f7;color:#132d37;font:15px/1.65 system-ui,sans-serif}
main{max-width:1140px;padding:24px;margin:auto}header{background:#11343d;color:white;padding:22px 28px;border-top:5px solid #4ac5ae}
h1{font-size:clamp(20px,4vw,29px);margin:.22em 0}p{margin:.55em 0}header small{color:#ace2d9}
form{display:flex;gap:10px;flex-wrap:wrap;padding:14px 0;align-items:center}
input,select,button{padding:9px;font:inherit;max-width:100%;border:1px solid #8ca5aa;border-radius:4px;background:white;color:inherit}
button{background:#155768;color:white;cursor:pointer}input[type=search]{flex:1;min-width:160px}
details{background:white;border-bottom:1px solid #dce5e7}summary{display:grid;grid-template-columns:90px 205px 1fr 125px;cursor:pointer;align-items:center;padding:11px;gap:10px}
summary:hover,details[open] summary{background:#e1f3ef}summary b{color:#086450}summary b:before{content:'＋ ';color:#476774}
details[open] b:before{content:'− '}[data-result="未検証"] b{color:#8c4d00}[data-result="不合格"] b{color:#b22222}
small,em{color:#456269;font-style:normal}em{font-size:12px;border:1px solid;padding:1px 5px}
dl{display:grid;grid-template-columns:145px 1fr;padding:14px 24px;margin:0;gap:6px;font-size:14px}
dt{font-weight:bold}dd{margin:0;overflow-wrap:anywhere}
@media(max-width:750px){main{padding:10px}summary{grid-template-columns:85px 1fr;gap:3px}summary span,summary small{grid-column:1/-1}dl{grid-template-columns:1fr}}
</style>`
  +`<main><header><small>AI-SE　／　統合検証版 v0.16.29　／　2026年12月14日</small>
<h1>スキル審査台帳　${ledger.length}本・${fields.length.toLocaleString('ja-JP')}項目</h1>
<p>合格 ${total.pass}　 不合格 ${total.fail}　 未検証 ${total.pending}　｜　正式受入は保留</p></header>
<p><strong>作成スキル　合格 ${summary.factory.pass} ／ 不合格 ${summary.factory.fail} ／ 未検証 ${summary.factory.pending}　${escape(summary.factory.decision)}</strong></p>
<p>v0.16.25 から判定が変わった項目は ${summary.changes.length} 件。重大不合格は ${summary.factory.critical.length} 件。実製品での発動や人間の受入は未確認です。</p>
<p>共通基準と環境をまとめた集計では合格 ${unique.pass}、不合格 ${unique.fail}、未検証 ${unique.pending}。原票再照合は以前の観測を含みます。</p>
<p>${escape(business.notice)}</p><p>「判定変更」で前回との差だけを表示します。項目を開くと合格条件・根拠・担当・前回（v0.16.25）の判定を確認できます。</p>
<form id="controls">
<input type="search" id="q" placeholder="識別子や根拠を検索" aria-label="識別子や根拠を検索">
<select id="skill" aria-label="スキル"><option value="">全スキル</option>${options(ledger.map(x=>x.name.slice(6)))}</select>
<select id="result" aria-label="判定"><option value="">全判定</option>${options(['合格','不合格','未検証'])}</select>
<select id="source" aria-label="評価方法"><option value="">全評価方法</option>${options(Object.values(labels))}</select>
<label><input id="changed" type="checkbox"> 判定変更</label>
<label><input id="critical" type="checkbox"> 重大</label>
<button type="reset">解除</button></form>
<p id="count" aria-live="polite">全${fields.length}件</p><noscript>検索にはJavaScriptが必要です。</noscript>
${fields.join('\n')}</main><script>
${filterRows.toString()}
const get=id=>document.getElementById(id)
const rows=Array.from(document.querySelectorAll('details'),el=>({
  el,...el.dataset,changed:el.dataset.changed==='true',critical:el.dataset.critical==='true',
  text:(el.dataset.skill+' '+el.textContent).toLowerCase()
}))
function refresh(){
  const subset=new Set(filterRows(rows,{query:get('q').value,skill:get('skill').value,
    result:get('result').value,source:get('source').value,changed:get('changed').checked,critical:get('critical').checked}))
  for(const row of rows)row.el.hidden=!subset.has(row)
  get('count').textContent=subset.size+' 件を表示 ／ 全 '+rows.length+' 件'
}
get('controls').addEventListener('input',refresh)
get('controls').addEventListener('reset',()=>queueMicrotask(refresh))
get('controls').addEventListener('submit',event=>event.preventDefault())
refresh()
</script></html>\n`
}
if(import.meta.main)process.stdout.write(render(JSON.parse(fs.readFileSync(process.argv[2]??'computed.json','utf8'))))

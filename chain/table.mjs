import assert from 'node:assert/strict'
const status=v=>v===true?'合格':v===false?'不合格':'未検証'
export function table({summary,rows}){
  const header=['区分','ID','今回の検査','累積判定','判定方法','確認事項','期待動作','評価範囲・不足理由','統合前の主判定','副担当と判定','統合理由','根拠（現行の根拠待ちは旧定義のみ）','旧台帳の主判定','旧台帳参照']
  const lines=rows.map(r=>{
    const sub=r.also??[]
    return [summary.group.find(g=>g.key===r.area).label,r.id,r.replay,status(r.ok),r.source,r.check,r.expected,r.scope,
      status(sub.length?r.primaryResult:r.ok),sub.map(x=>x.row.id+' '+status(x.row.ok)+' '+x.row.scope).join(' ｜ '),
      sub.map(x=>x.reason).join(' ｜ '),[...r.refs,...sub.flatMap(x=>x.row.refs)].join(' ｜ '),
      status(r.history.ok),r.history.ref]
  })
  const quote=v=>{
    assert.equal(typeof v,'string')
    assert.ok(!/^[\s\uFEFF]*[=+@-]|[\r\n]/u.test(v.normalize('NFKC')))
    return '"'+v.replaceAll('"','""')+'"'
  }
  return '\uFEFF'+[header,...lines].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n'
}

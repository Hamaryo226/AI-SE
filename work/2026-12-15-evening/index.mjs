// G2 records identify individual assertions. The v41 follow-up also supplied test-level notes.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {unpack} from '../../ridge/office/package.mjs'
import {digest} from './candidate.mjs'
const dir=resolve(process.argv[2])
const load=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)))
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const candidate=load('observed/run.json')
assert.equal(candidate.hash,digest)
const old=load('../2026-12-15/observed/run.json')
const prior=load('../2026-12-15/classification.json')
const g2=load('../../g2/evidence/catalog.json')
const zip=readFileSync(new URL('AI-SE-0.16.42-preview.zip',import.meta.url))
assert.equal(hash(zip),digest)
const files=unpack(zip)
const baseline=load('../../ridge/evidence/local.json')
const review=load('evidence/mutations.json')
assert.equal(review.zip,digest)
assert.equal(review.results.filter(r=>r.revised==='detected').length,17)
const overrides={
  'contracts:80':[[[85,89,98,99,101,104,105,106],'静的','構文・対応表・順序。実DB動作は別試験']],
  'policy-continuity:73':[[[77,81,83],'試験内指定','組織規約と架空のUS-02に対する明示値'],[[91,92,93,94],'前後比較','並べ替え前後の同一性']],
  'pairs:99':[[[129,130],'手計算','改善・悪化・双方誤りの試行ID表。各処理を別々に照合']],
  'g4-integration:22':[[[24,25],'試験内指定','親数13と条件数36'],[[28,31],'観測表','2時点を含む全組と条件の見出し'],
    [[30,33,34,35],'出力整合','自己申告と観測値・期待値の比較'],[[38],'試験内指定','2契約の差、両時点の開始と受領0']]
}
const counts={}
const rows=candidate.tests.map((test,i)=>{
  const t=old.tests[i]
  assert.equal(t.file,test.file)
  const rename=t.name.replace('v0.16.41の要約','v0.16.42の要約').replace('旧11版','旧12版')
  assert.ok(test.name===t.name||test.name===rename)
  const key=test.file.slice(5,-9)+':'+test.line
  const src=files.get(test.file)
  const sameSource=hash(src)===baseline.sha256[test.file]
  const identical=t.name===test.name&&JSON.stringify(t.checks)===JSON.stringify(test.checks)
  const notes=[...prior.index,...prior.extra].filter(r=>r.file===t.file&&r.name===t.name)
  assert.ok(notes.length<=1)
  const note=notes[0]
  const priorTest=g2.rows.find(r=>r.file===t.file&&r.name===t.name&&r.line===t.line)
  const manual=overrides[key]
  if(manual)assert.deepEqual(manual.flatMap(([ns])=>ns).sort((a,b)=>a-b),test.checks.map(c=>c.n))
  const checks=test.checks.map(({n,code})=>{
    assert.equal(src.toString().split('\n')[n-1].trim(),code)
    const explicit=manual?.find(([ns])=>ns.includes(n))
    let kind='未分類',source='要読解'
    if(explicit){
      kind=explicit[1];source=explicit[2]
    }else if(sameSource&&priorTest){
      const rec=priorTest.checks.find(c=>c.n===n&&c.code===code)
      if(rec&&rec.kind!=='未分類'){
        kind=rec.kind;source='G2 同一試験ファイル・同一検査式。'+rec.basis
      }
    }
    counts[kind]=(counts[kind]??0)+1
    return {n,kind,source,code}
  })
  const noteText=manual?'新版で検査行を個別点検':identical&&note?'旧版の試験単位の参考情報。'+(note.reason??note.basis):''
  return {file:test.file,line:test.line,name:test.name,sameSource,identical,note:noteText,checks}
})
assert.equal(rows.length,521)
for(const key of Object.keys(overrides))assert.ok(rows.some(t=>t.file.slice(5,-9)+':'+t.line===key))
const unknown=rows.filter(t=>t.checks.some(c=>c.kind==='未分類'))
const summary={release:candidate.release,zip:digest,tests:rows.length,matchingG2Files:new Set(rows.filter(t=>t.sameSource).map(t=>t.file)).size,
  unchangedAssertionsSince41:rows.filter(t=>t.identical).length,counts,
  total:rows.flatMap(t=>t.checks).length,withUnknown:unknown.length,
  onlyUnknown:unknown.filter(t=>t.checks.every(c=>c.kind==='未分類')).length}
const ranked=Object.entries(Object.groupBy(unknown,t=>t.file)).map(([file,group])=>({
  file,unresolved:group.flatMap(t=>t.checks).filter(c=>c.kind==='未分類').length,tests:group.length
})).sort((a,b)=>b.unresolved-a.unresolved)
mkdirSync(dir)
writeFileSync(join(dir,'checks.json'),JSON.stringify({summary,ranked,rows},null,2)+'\n')
writeFileSync(join(dir,'index.md'),`# v0.16.42 試験別索引

[各行の式と出典](checks.json) ｜ [観測記録](../observed/run.json)

521試験の検査行を延べ${summary.total}組記録した。同一試験の同一行は反復しても1組。試験ファイルと式が共にG2と同一のときだけ、旧分類を検査行に引き継いだ。最新版で修正した4試験は今回の個別分類を優先した。旧版の試験単位のメモは参考情報で、各行の分類には加えない。共通処理と業務要件の独立性は別途審査する。

未分類は${counts.未分類}組、該当する試験は${summary.withUnknown}件、全行が未分類の試験は${summary.onlyUnknown}件。今回の件数は対象版・集計規則が異なるためG2と単純比較できない。

| 試験名と定義行 | 出典区分と検査行 | 試験単位の参考情報 |
|---|---|---|
${rows.map(r=>['',r.file+':'+r.line+' '+r.name,Object.entries(Object.groupBy(r.checks,c=>c.kind)).map(([k,v])=>k+' '+v.map(c=>c.n).join(',')).join(' ／ '),r.note||'—',''].map(s=>s.replaceAll('|','&#124;')).join('|')).join('\n')}
`)
console.log(JSON.stringify(summary))
